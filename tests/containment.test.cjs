"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { preview, apply, bindings } = require("../src/containment.cjs");
const { fixture } = require("../web/core.js");
const now = "2026-12-30T11:00:00.000Z";
const later = "2026-12-30T11:01:00.000Z";
const id = "a".repeat(64),
  id2 = "b".repeat(64);
function inventory() {
  const x = fixture();
  x.mode = "incident";
  x.targets = ["A001"];
  return x;
}
function bind(over = {}) {
  return {
    schemaVersion: 1,
    containers: [
      {
        containerId: id,
        actorIds: ["A001"],
        coverage: "known-as-reported",
        policy: "approved",
        ...over,
      },
    ],
  };
}
function state(over = {}) {
  return {
    id,
    approved: true,
    running: true,
    paused: false,
    restarting: false,
    status: "running",
    started: "2026-12-30T10:00:00.000000000Z",
    restart: "no",
    autoRemove: false,
    orchestrated: false,
    ...over,
  };
}
function fake(initial = state()) {
  let current = initial;
  const calls = [];
  return {
    calls,
    identity() {
      return "daemon-fingerprint";
    },
    inspect(i) {
      calls.push(["inspect", i]);
      return { ...current };
    },
    stop(i) {
      calls.push(["stop", i]);
      current = { ...current, running: false, status: "exited" };
    },
  };
}
function p(a = fake(), w = inventory(), b = bind()) {
  return preview(w, b, a, now);
}
function go(
  a,
  w = inventory(),
  b = bind(),
  plan = p(a, w, b),
  confirm = plan.digest,
  at = later,
) {
  return apply(w, b, plan, confirm, a, at);
}
test("eligible preview is read only and retains issuer plan", () => {
  const a = fake();
  const plan = p(a);
  assert.equal(plan.rows[0].decision, "eligible");
  assert(!a.calls.some((c) => c[0] === "stop"));
  assert(plan.grants.rows.length > 0);
});
test("approved exact container stops, but incident not certified", () => {
  const a = fake();
  const r = go(a);
  assert.equal(r.rows[0].result, "stop-observed");
  assert.equal(r.incidentContained, false);
  assert.equal(r.status, "local-stop-observed");
  assert.deepEqual(
    a.calls.filter((c) => c[0] === "stop"),
    [["stop", id]],
  );
});
test("one selected container with outside consumer is blocked", () => {
  const a = fake();
  assert.equal(
    p(a, inventory(), bind({ actorIds: ["A001", "A002"] })).rows[0].decision,
    "shared",
  );
  assert(!a.calls.length);
});
test("unknown coverage is blocked", () =>
  assert.equal(
    p(fake(), inventory(), bind({ coverage: "unknown" })).rows[0].decision,
    "unknown-consumers",
  ));
test("protected container blocked", () =>
  assert.equal(
    p(fake(), inventory(), bind({ policy: "protected" })).rows[0].decision,
    "protected",
  ));
test("missing actor runtime visible", () => {
  const w = inventory();
  w.targets = ["A001", "A002"];
  assert.deepEqual(p(fake(), w).unmappedActors, ["A002"]);
});
test("unapproved container label blocked", () =>
  assert.equal(
    p(fake(state({ approved: false }))).rows[0].decision,
    "not-enrolled",
  ));
test("restart policy rejected", () =>
  assert.equal(
    p(fake(state({ restart: "always" }))).rows[0].decision,
    "unsafe-lifecycle",
  ));
test("orchestrated container rejected", () =>
  assert.equal(
    p(fake(state({ orchestrated: true }))).rows[0].decision,
    "unsafe-lifecycle",
  ));
test("auto removal rejected", () =>
  assert.equal(
    p(fake(state({ autoRemove: true }))).rows[0].decision,
    "unsafe-lifecycle",
  ));
test("paused container rejected", () =>
  assert.equal(
    p(fake(state({ paused: true, status: "paused" }))).rows[0].decision,
    "unsafe-lifecycle",
  ));
test("already stopped stays nonactionable", () =>
  assert.equal(
    p(fake(state({ running: false, status: "exited" }))).rows[0].decision,
    "already-stopped",
  ));
test("tabletop cannot execute", () => {
  const a = fake();
  const w = inventory();
  w.mode = "tabletop";
  const plan = p(a, w);
  assert.throws(() => go(a, w, bind(), plan), /tabletop/);
  assert(!a.calls.some((c) => c[0] === "stop"));
});
test("wrong digest rejected", () => {
  const a = fake();
  assert.throws(
    () => go(a, inventory(), bind(), p(a), "a".repeat(64)),
    /confirmation/,
  );
  assert(!a.calls.some((c) => c[0] === "stop"));
});
test("expired plan rejected", () => {
  const a = fake();
  assert.throws(
    () =>
      go(a, inventory(), bind(), p(a), undefined, "2026-12-30T11:06:00.000Z"),
    /expired/,
  );
});
test("changed plan denied prior to any stop", () => {
  const a = fake();
  const plan = p(a);
  plan.rows[0].containerId = id2;
  assert.throws(() => go(a, inventory(), bind(), plan), /confirmation/);
});
test("changed inventory rejected", () => {
  const a = fake();
  const plan = p(a);
  const w = inventory();
  w.actors[0].label = "Changed";
  assert.throws(() => go(a, w, bind(), plan), /changed/);
});
test("daemon identity changed rejected", () => {
  const a = fake();
  const plan = p(a);
  a.identity = () => "other-daemon";
  assert.throws(() => go(a, inventory(), bind(), plan), /changed/);
});
test("new workload invocation rejected", () => {
  const a = fake();
  const plan = p(a);
  a.inspect = () => state({ started: "2026-12-30T10:01:00Z" });
  assert.throws(() => go(a, inventory(), bind(), plan), /changed/);
});
test("failed stop and running postcondition stay unresolved", () => {
  const a = fake();
  a.stop = () => {
    throw Error("secret");
  };
  const r = go(a);
  assert.equal(r.rows[0].result, "stop-unconfirmed");
  assert.equal(r.status, "partial");
  assert(!JSON.stringify(r).includes("secret"));
});
test("stop returns but process still running is not success", () => {
  const a = fake();
  a.stop = () => {};
  assert.equal(go(a).rows[0].result, "stop-unconfirmed");
});
test("inspection failure cannot be interpreted as stopped", () => {
  const a = fake();
  a.stop = () => {
    a.inspect = () => {
      throw Error("gone");
    };
  };
  assert.equal(go(a).rows[0].result, "verification-unavailable");
});
test("duplicate container bindings rejected", () => {
  const b = bind();
  b.containers.push(b.containers[0]);
  assert.throws(() => bindings(b, inventory()), /binding/);
});
test("invalid container ID and unknown actor rejected", () => {
  assert.throws(() => bindings(bind({ containerId: "--all" }), inventory()));
  assert.throws(() => bindings(bind({ actorIds: ["A999"] }), inventory()));
});
test("untrusted extra keys rejected", () =>
  assert.throws(() =>
    bindings(bind({ command: "docker stop all" }), inventory()),
  ));
test("provider list covers non-AI IAM types", () => {
  const { providers } = require("../web/core.js");
  for (const key of [
    "entra-user-session",
    "entra-app-session",
    "aws-access-key",
    "aws-role-session",
  ])
    assert.ok(providers[key]);
});
test("failed journal before stop leaves workload untouched", () => {
  const a = fake();
  const plan = p(a);
  const r = apply(inventory(), bind(), plan, plan.digest, a, later, (e) => {
    if (e.type === "stop-intent") throw Error("disk full");
  });
  assert.equal(r.status, "partial");
  assert.equal(r.rows[0].result, "audit-unavailable-not-attempted");
  assert(!a.calls.some((x) => x[0] === "stop"));
});
test("journal after stop failure is expressly partial", () => {
  const a = fake();
  const plan = p(a);
  const r = apply(inventory(), bind(), plan, plan.digest, a, later, (e) => {
    if (e.type === "stop-result") throw Error("disk full");
  });
  assert.equal(r.status, "partial");
  assert.equal(r.auditFailed, true);
  assert.equal(r.rows[0].audit, "result-journal-failed");
});
test("unresolved actor preserves partial result after legitimate stop", () => {
  const a = fake();
  const w = inventory();
  w.targets = ["A001", "A002"];
  const r = go(a, w);
  assert.equal(r.status, "partial");
  assert.equal(r.rows[0].result, "stop-observed");
  assert.deepEqual(r.unmappedActors, ["A002"]);
});
test("journal records exact intent before actual stop", () => {
  const a = fake();
  const plan = p(a);
  const events = [];
  const stop = a.stop;
  a.stop = (i) => {
    events.push("stop");
    stop(i);
  };
  apply(inventory(), bind(), plan, plan.digest, a, later, (e) =>
    events.push(e.type),
  );
  assert.deepEqual(events, [
    "approved-preview",
    "stop-intent",
    "stop",
    "stop-result",
    "final-observation",
  ]);
});
test("bad post-stop daemon cannot prove containment", () => {
  const a = fake();
  const original = a.stop;
  a.stop = (i) => {
    original(i);
    a.identity = () => "changed";
  };
  assert.equal(go(a).rows[0].result, "verification-unavailable");
});
test("unexpected socket and remote endpoints are rejected before Docker invocation", () => {
  const { openDocker } = require("../src/docker-adapter.cjs");
  assert.throws(() => openDocker("tcp://localhost:2375"));
  assert.throws(() => openDocker(__filename));
});

test("restarted after first observation is partial", () => {
  const a = fake();
  const original = a.inspect;
  let stopped = false,
    reads = 0;
  const stop = a.stop;
  a.stop = (i) => {
    stop(i);
    stopped = true;
  };
  a.inspect = (i) => {
    const v = original(i);
    if (stopped && ++reads >= 2) return state();
    return v;
  };
  const r = go(a);
  assert.equal(r.rows[0].result, "restarted-or-changed");
  assert.equal(r.status, "partial");
});
