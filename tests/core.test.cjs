"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parse,
  validate,
  plan,
  blank,
  appendObservation,
  redacted,
  fixture,
  providers,
} = require("../web/core.js");
const now = "2026-12-30T11:00:00.000Z";
const stamp = "2026-12-30T10:00:00.000Z";
const fresh = () => fixture();
const clone = (o) => JSON.parse(JSON.stringify(o));
const row = (p, id) => p.rows.find((x) => x.grantId === id);
const add = (s, id, kind, at = stamp) =>
  appendObservation(s, { grantId: id, kind, at });

test("blank inventory is explicitly unassessed", () => {
  const p = plan(blank(), now);
  assert.equal(p.rows.length, 0);
  assert.equal(p.coverage, "unassessed");
  assert.equal(p.allMappedRecentIssuerObservations, false);
});
test("fixture includes direct, shared and unmapped grants", () => {
  const p = plan(fresh(), now);
  assert.equal(row(p, "G001").relation, "shared");
  assert.equal(row(p, "G002").relation, "targeted");
  assert.equal(row(p, "G003").relation, "unmapped");
  assert.equal(p.unknownCoverage, true);
});
test("grant not selected is excluded", () => {
  const p = plan(fresh(), now);
  assert.equal(row(p, "G004"), undefined);
});
test("disconnect is never issuer absence", () => {
  const p = plan(add(fresh(), "G002", "client-disconnected"), now);
  assert.equal(row(p, "G002").status, "client-only");
  assert.equal(p.allMappedRecentIssuerObservations, false);
});
test("issuer action is not confirmed absence", () => {
  const p = plan(add(fresh(), "G002", "issuer-action-reported"), now);
  assert.equal(row(p, "G002").status, "issuer-action-reported");
});
test("provider absence is manual attestation", () => {
  const p = plan(add(fresh(), "G002", "issuer-absence-observed"), now);
  assert.equal(row(p, "G002").status, "issuer-absence-reported");
  assert.equal(p.attestation, "user-reported-only");
});
test("denial alone cannot establish issuer absence", () => {
  assert.throws(
    () => add(fresh(), "G002", "independent-denial-observed"),
    /observation/,
  );
});
test("independent denial after absence retains bounded evidence", () => {
  let s = add(fresh(), "G002", "issuer-absence-observed");
  s = add(s, "G002", "independent-denial-observed");
  assert.equal(row(plan(s, now), "G002").status, "denial-reported");
});
for (const kind of [
  "issuer-active-observed",
  "reauthorized",
  "verification-unavailable",
  "issuer-action-reported",
]) {
  test(`${kind} invalidates prior absence`, () => {
    let s = add(fresh(), "G002", "issuer-absence-observed");
    s = add(s, "G002", kind);
    assert.notEqual(
      row(plan(s, now), "G002").status,
      "issuer-absence-reported",
    );
  });
}
test("client-side update after issuer observation does not erase it", () => {
  let s = add(fresh(), "G002", "issuer-absence-observed");
  s = add(s, "G002", "client-disconnected");
  assert.equal(row(plan(s, now), "G002").status, "issuer-absence-reported");
});
test("stale and future observations do not turn green", () => {
  let s = add(
    fresh(),
    "G002",
    "issuer-absence-observed",
    "2026-12-28T10:00:00.000Z",
  );
  assert.equal(row(plan(s, now), "G002").status, "stale");
  s = add(
    fresh(),
    "G002",
    "issuer-absence-observed",
    "2026-12-31T10:00:00.000Z",
  );
  assert.equal(row(plan(s, now), "G002").status, "future-observation");
});
test("same timestamp allowed; backwards per grant rejected", () => {
  let s = add(fresh(), "G002", "issuer-absence-observed");
  assert.throws(
    () => add(s, "G002", "issuer-active-observed", "2026-12-29T10:00:00.000Z"),
    /observation/,
  );
});
test("unknown coverage stays unknown after all mapped grants have reported absence", () => {
  let s = add(fresh(), "G001", "issuer-absence-observed");
  s = add(s, "G002", "issuer-absence-observed");
  const p = plan(s, now);
  assert.equal(p.allMappedRecentIssuerObservations, true);
  assert.equal(p.unknownCoverage, true);
  assert.notEqual(p.coverage, "complete");
});
test("redacted report never contains aliases or private grant IDs", () => {
  const s = fresh();
  const serialized = JSON.stringify(redacted(plan(s, now)));
  for (const a of [...s.actors, ...s.grants])
    assert.ok(!serialized.includes(a.label));
  assert.ok(!serialized.includes("A001"));
  assert.ok(!serialized.includes("G001"));
  assert.ok(serialized.includes("user-reported-only"));
});
test("strict import accepts own round trip", () =>
  assert.deepEqual(validate(parse(JSON.stringify(fresh()))), fresh()));
for (const data of [
  '{"a":1,"a":2}',
  '{"__proto__":{"a":1}}',
  '{"a":1,}',
  "[1,]",
  "1e999",
  '"\\uZZZZ"',
  "[[]] trailing",
  "[".repeat(40) + "]".repeat(40),
])
  test(`strict parse rejects ${data.slice(0, 24)}`, () =>
    assert.throws(() => parse(data)));
test("duplicate IDs rejected", () => {
  let s = fresh();
  s.actors.push(clone(s.actors[0]));
  assert.throws(() => validate(s), /actor/);
});
test("duplicate edge rejected", () => {
  let s = fresh();
  s.grants[0].consumers.push(s.grants[0].consumers[0]);
  assert.throws(() => validate(s), /consumer/);
});
test("dangling reference rejected", () => {
  let s = fresh();
  s.grants[0].consumers = ["A999"];
  assert.throws(() => validate(s), /consumer/);
});
test("unknown keys and credential-shaped labels rejected without echo", () => {
  let s = fresh();
  s.grants[0].token = "DO_NOT_ECHO";
  assert.throws(
    () => validate(s),
    (e) => !e.message.includes("DO_NOT_ECHO"),
  );
  s = fresh();
  s.actors[0].label = "ghp_0123456789abcdef1234567890";
  assert.throws(
    () => validate(s),
    (e) => !e.message.includes("ghp_"),
  );
});
test("invalid timestamps and unsupported kinds fail closed", () => {
  let s = fresh();
  s.observations = [
    {
      grantId: "G002",
      kind: "issuer-absence-observed",
      at: "2026-02-31T10:00:00.000Z",
    },
  ];
  assert.throws(() => validate(s));
  s = fresh();
  s.grants[0].kind = "unknown-provider";
  assert.throws(() => validate(s));
});
test("provider actions only use fixed official HTTPS guidance", () => {
  for (const v of Object.values(providers)) {
    assert.match(v.source, /^https:\/\//);
    assert.ok(v.action.length > 20);
    assert.ok(v.verify.length > 20);
  }
});
test("escaped duplicate key cannot bypass strict parser", () =>
  assert.throws(() => parse('{"a":1,"\\u0061":2}'), /duplicate/));
test("recent denial cannot refresh old issuer observation", () => {
  let s = add(
    fresh(),
    "G002",
    "issuer-absence-observed",
    "2026-12-28T10:00:00.000Z",
  );
  s = add(s, "G002", "independent-denial-observed", stamp);
  assert.equal(row(plan(s, now), "G002").status, "stale");
});
test("no matching target is not considered successful", () => {
  let s = fresh();
  s.targets = [];
  const p = plan(s, now);
  assert.equal(p.allMappedRecentIssuerObservations, false);
  assert.equal(p.coverage, "unassessed");
});
test("unmapped actor reported, not silently omitted", () => {
  let s = fresh();
  s.actors.push({ id: "A003", label: "Unmapped Worker" });
  s.targets = ["A003"];
  const p = plan(s, now);
  assert.deepEqual(p.unmappedTargets, ["A003"]);
  assert.equal(p.unknownCoverage, true);
  assert.equal(p.allMappedRecentIssuerObservations, false);
});
test("known consumer scope cannot be declared without a consumer", () => {
  let s = fresh();
  s.grants[0].consumers = [];
  assert.throws(() => validate(s), /consumer/);
});
test("unknown responsible authority requires review even for mapped grant", () => {
  const s = fresh();
  s.grants[1].ownerRole = "unknown";
  assert.equal(row(plan(s, now), "G002").requiresImpactReview, true);
});
test("provider catalogue is immutable, arbitrary source URLs cannot be imported", () => {
  let s = fresh();
  s.grants[0].source = "https://evil.test";
  assert.throws(() => validate(s));
  assert.throws(() => {
    providers["github-oauth"].source = "https://evil.test";
  }, TypeError);
});
