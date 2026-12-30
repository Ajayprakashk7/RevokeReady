"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const core = require("../web/core.js");
const cli = path.join(__dirname, "../src/cli.cjs");
const run = (...args) =>
  cp.spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const fixture = path.join(__dirname, "../examples/tabletop.json");
const temp = (fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "revokeready-"));
  try {
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
test("demo emits redacted tabletop report", () => {
  const r = run("demo");
  assert.equal(r.status, 0);
  const p = JSON.parse(r.stdout);
  assert.equal(p.mode, "tabletop");
  assert.equal(p.rows.length, 3);
  assert.equal(p.attestation, "user-reported-only");
  assert.ok(!r.stdout.includes("Research Agent"));
});
test("validate authentic fixture only establishes schema shape", () => {
  const r = run("validate", fixture);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).status, "valid-structure-only");
});
test("plan omits private aliases", () => {
  const r = run("plan", fixture);
  assert.equal(r.status, 0);
  assert.ok(!r.stdout.includes("Research project key"));
  assert.equal(JSON.parse(r.stdout).unknownCoverage, true);
});
test("unknown commands and extra arguments fail closed", () => {
  for (const args of [
    [],
    ["--version", "plan"],
    ["plan"],
    ["demo", "garbage"],
    ["plan", fixture, "--private"],
  ]) {
    const r = run(...args);
    assert.equal(r.status, 2);
    assert.equal(r.stdout, "");
  }
});
test("malformed and secret-shaped input not echoed", () =>
  temp((dir) => {
    const p = path.join(dir, "input.json");
    fs.writeFileSync(p, '{"secret":"ghp_EXAMPLECAUTION","secret":"repeat"}');
    const r = run("plan", p);
    assert.equal(r.status, 2);
    assert.ok(!r.stderr.includes("EXAMPLECAUTION"));
    assert.equal(r.stdout, "");
  }));
test("invalid utf8 and oversized file fail closed", () =>
  temp((dir) => {
    const p = path.join(dir, "input.json");
    for (const bytes of [
      Buffer.from([0xff, 0xff]),
      Buffer.alloc(core.limit + 1, 0x20),
    ]) {
      fs.writeFileSync(p, bytes);
      assert.equal(run("validate", p).status, 2);
    }
  }));
test("directories and hardlink aliases rejected", () =>
  temp((dir) => {
    assert.equal(run("validate", dir).status, 2);
    const a = path.join(dir, "a.json"),
      b = path.join(dir, "b.json");
    fs.writeFileSync(a, JSON.stringify(core.fixture()));
    fs.linkSync(a, b);
    assert.equal(run("validate", a).status, 2);
    assert.equal(run("validate", b).status, 2);
  }));
test("symlink input rejected where supported", (t) =>
  temp((dir) => {
    const a = path.join(dir, "a.json"),
      b = path.join(dir, "b.json");
    fs.writeFileSync(a, JSON.stringify(core.fixture()));
    try {
      fs.symlinkSync(a, b);
    } catch (e) {
      if (process.platform === "win32" && e.code === "EPERM") {
        t.skip("Windows runner does not permit symlinks");
        return;
      }
      throw e;
    }
    assert.equal(run("plan", b).status, 2);
  }));
