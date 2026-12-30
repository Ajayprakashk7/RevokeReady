"use strict";
const crypto = require("node:crypto");
const core = require("../web/core.js");
const TTL = 5 * 60 * 1000;
const ID = /^[a-f0-9]{64}$/;
function reject(code) {
  throw Error(code);
}
function exact(x, keys) {
  return (
    x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).length === keys.length &&
    keys.every((k) => Object.hasOwn(x, k))
  );
}
function canonical(x) {
  if (Array.isArray(x)) return "[" + x.map(canonical).join(",") + "]";
  if (x && typeof x === "object")
    return (
      "{" +
      Object.keys(x)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(x[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(x);
}
function hash(x) {
  return crypto.createHash("sha256").update(canonical(x)).digest("hex");
}
function iso(s) {
  if (
    typeof s !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString() !== s
  )
    reject("invalid-time");
  return s;
}
function bindings(input, workspace) {
  if (
    !exact(input, ["schemaVersion", "containers"]) ||
    input.schemaVersion !== 1 ||
    !Array.isArray(input.containers) ||
    input.containers.length > 25
  )
    reject("invalid-bindings");
  const known = new Set(workspace.actors.map((a) => a.id));
  const used = new Set();
  return {
    schemaVersion: 1,
    containers: input.containers
      .map((b) => {
        if (
          !exact(b, ["containerId", "actorIds", "coverage", "policy"]) ||
          typeof b.containerId !== "string" ||
          !ID.test(b.containerId) ||
          used.has(b.containerId) ||
          !Array.isArray(b.actorIds) ||
          b.actorIds.length === 0 ||
          b.actorIds.length > 200 ||
          new Set(b.actorIds).size !== b.actorIds.length ||
          b.actorIds.some((id) => !known.has(id)) ||
          !["known-as-reported", "unknown"].includes(b.coverage) ||
          !["approved", "protected"].includes(b.policy)
        )
          reject("invalid-binding");
        used.add(b.containerId);
        return {
          containerId: b.containerId,
          actorIds: [...b.actorIds].sort(),
          coverage: b.coverage,
          policy: b.policy,
        };
      })
      .sort((a, b) => a.containerId.localeCompare(b.containerId)),
  };
}
function inspect(adapter, id) {
  try {
    const s = adapter.inspect(id);
    if (
      !exact(s, [
        "id",
        "approved",
        "running",
        "paused",
        "restarting",
        "status",
        "started",
        "restart",
        "autoRemove",
        "orchestrated",
      ]) ||
      s.id !== id ||
      [
        "approved",
        "running",
        "paused",
        "restarting",
        "autoRemove",
        "orchestrated",
      ].some((k) => typeof s[k] !== "boolean") ||
      typeof s.started !== "string" ||
      s.started.length > 64 ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(s.started) ||
      ![
        "created",
        "running",
        "paused",
        "restarting",
        "removing",
        "exited",
        "dead",
      ].includes(s.status) ||
      !["no", "", "always", "unless-stopped", "on-failure"].includes(s.restart)
    )
      return null;
    return { ...s };
  } catch {
    return null;
  }
}
function classify(s) {
  if (!s) return "inspection-unavailable";
  if (!s.approved) return "not-enrolled";
  if (
    !["no", ""].includes(s.restart) ||
    s.autoRemove ||
    s.orchestrated ||
    s.paused ||
    s.restarting
  )
    return "unsafe-lifecycle";
  if (!s.running && ["created", "exited"].includes(s.status))
    return "already-stopped";
  if (s.running && s.status === "running") return "eligible";
  return "unsafe-lifecycle";
}
function identity(adapter) {
  const value = adapter.identity();
  if (
    typeof value !== "string" ||
    value.length > 128 ||
    !/^[a-zA-Z0-9._:-]+$/.test(value)
  )
    reject("daemon-unavailable");
  return value;
}
function preview(input, bindingInput, adapter, at = new Date().toISOString()) {
  const s = core.validate(input),
    b = bindings(bindingInput, s);
  iso(at);
  const target = new Set(s.targets);
  const daemon = identity(adapter);
  const seen = new Set();
  const rows = [];
  for (const c of b.containers) {
    const matched = c.actorIds.filter((id) => target.has(id));
    if (!matched.length) continue;
    matched.forEach((id) => seen.add(id));
    let decision,
      observed = null;
    if (c.policy === "protected") decision = "protected";
    else if (c.actorIds.some((id) => !target.has(id))) decision = "shared";
    else if (c.coverage === "unknown") decision = "unknown-consumers";
    else {
      observed = inspect(adapter, c.containerId);
      decision = classify(observed);
    }
    rows.push({
      containerId: c.containerId,
      actorIds: c.actorIds,
      decision,
      observed,
    });
  }
  const body = {
    schemaVersion: 1,
    kind: "local-docker-stop-preview",
    mode: s.mode,
    createdAt: at,
    expiresAt: new Date(Date.parse(at) + TTL).toISOString(),
    daemon,
    scopeHash: hash({ workspace: s, bindings: b }),
    rows,
    unmappedActors: s.targets.filter((a) => !seen.has(a)).sort(),
    grants: core.redacted(core.plan(s, at)),
    notice:
      "Private preview. Only explicitly enrolled local Docker containers may be stopped. Issuer revocation, remote jobs, restart/recreation and unsupported access are separate. No incident containment is certified.",
  };
  return { ...body, digest: hash(body) };
}
function apply(
  input,
  bindingInput,
  plan,
  confirm,
  adapter,
  time = () => new Date().toISOString(),
  journal = () => {},
) {
  const clock = typeof time === "function" ? time : () => time;
  if (!plan || typeof plan !== "object" || Array.isArray(plan))
    reject("invalid-plan");
  const { digest, ...body } = plan;
  if (
    typeof digest !== "string" ||
    !ID.test(digest) ||
    digest !== confirm ||
    digest !== hash(body)
  )
    reject("confirmation-mismatch");
  if (core.validate(input).mode !== "incident" || plan.mode !== "incident")
    reject("tabletop-not-executable");
  const approvedAt = Date.parse(iso(plan.createdAt));
  const current = Date.parse(iso(clock()));
  if (current < approvedAt || current - approvedAt > TTL)
    reject("expired-plan");
  // All preflight observations must still match before any action.
  const fresh = preview(input, bindingInput, adapter, plan.createdAt);
  if (canonical(fresh) !== canonical(plan)) reject("plan-changed-repreview");
  // Journal intent before any external action; a failed write must stop the batch.
  journal({
    type: "approved-preview",
    digest,
    at: iso(clock()),
    eligible: fresh.rows.filter((r) => r.decision === "eligible").length,
  });
  const results = [];
  let auditFailed = false;
  for (const row of fresh.rows) {
    const base = {
      containerId: row.containerId,
      actorIds: row.actorIds,
      decision: row.decision,
    };
    if (auditFailed) {
      results.push({ ...base, result: "audit-unavailable-not-attempted" });
      continue;
    }
    if (row.decision !== "eligible") {
      results.push({
        ...base,
        result:
          row.decision === "already-stopped"
            ? "already-stopped-observed"
            : "not-attempted",
      });
      continue;
    }
    try {
      if (
        Date.parse(iso(clock())) - approvedAt > TTL ||
        Date.parse(iso(clock())) < approvedAt ||
        identity(adapter) !== fresh.daemon ||
        canonical(inspect(adapter, row.containerId)) !== canonical(row.observed)
      ) {
        results.push({ ...base, result: "preflight-changed" });
        continue;
      }
    } catch {
      results.push({ ...base, result: "preflight-unavailable" });
      continue;
    }
    try {
      journal({
        type: "stop-intent",
        containerId: row.containerId,
        at: iso(clock()),
      });
    } catch {
      auditFailed = true;
      results.push({ ...base, result: "audit-unavailable-not-attempted" });
      continue;
    }
    if (
      Date.parse(iso(clock())) - approvedAt > TTL ||
      Date.parse(iso(clock())) < approvedAt
    ) {
      results.push({ ...base, result: "approval-expired-before-stop" });
      continue;
    }
    let acknowledgement = true;
    try {
      adapter.stop(row.containerId);
    } catch {
      acknowledgement = false;
    }
    let after = null;
    try {
      if (identity(adapter) === fresh.daemon)
        after = inspect(adapter, row.containerId);
    } catch {}
    const stopped =
      after &&
      classify(after) === "already-stopped" &&
      after.status === "exited" &&
      after.started === row.observed.started;
    const outcome = {
      ...base,
      result: !after
        ? "verification-unavailable"
        : stopped
          ? acknowledgement
            ? "stop-observed"
            : "stop-observed-after-error"
          : "stop-unconfirmed",
      acknowledgement,
      observedAt: iso(clock()),
    };
    try {
      journal({ type: "stop-result", ...outcome });
    } catch {
      auditFailed = true;
      outcome.audit = "result-journal-failed";
    }
    results.push(outcome);
  }
  // Recheck all previously observed stopped objects at the end of the batch.
  // These observations are sequential and cannot prove simultaneous isolation.
  for (const result of results) {
    if (
      ![
        "stop-observed",
        "stop-observed-after-error",
        "already-stopped-observed",
      ].includes(result.result)
    )
      continue;
    const original = fresh.rows.find(
      (r) => r.containerId === result.containerId,
    );
    let final = null;
    try {
      if (identity(adapter) === fresh.daemon)
        final = inspect(adapter, result.containerId);
    } catch {}
    result.finalObservedAt = iso(clock());
    if (
      !final ||
      classify(final) !== "already-stopped" ||
      final.started !== original.observed.started
    ) {
      result.initialResult = result.result;
      result.result = final
        ? "restarted-or-changed"
        : "final-verification-unavailable";
    }
    if (!auditFailed) {
      try {
        journal({
          type: "final-observation",
          containerId: result.containerId,
          result: result.result,
          at: result.finalObservedAt,
        });
      } catch {
        auditFailed = true;
        result.audit = "final-journal-failed";
      }
    }
  }
  const localOkay =
    !auditFailed &&
    results.length > 0 &&
    !fresh.unmappedActors.length &&
    results.every((r) =>
      ["stop-observed", "already-stopped-observed"].includes(r.result),
    );
  return {
    schemaVersion: 1,
    kind: "local-docker-stop-receipt",
    status: localOkay ? "local-stop-observed" : "partial",
    incidentContained: false,
    auditFailed,
    planDigest: digest,
    rows: results,
    unmappedActors: fresh.unmappedActors,
    grants: fresh.grants,
    notice:
      "Observed local state only, at check time. No issuer was contacted or grant revoked. A new process, external orchestrator, remote task, undiscovered access or copied data may persist. Re-check independently from a trusted control plane.",
  };
}
module.exports = { preview, apply, bindings, hash, canonical, ID };
