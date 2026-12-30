"use strict";
// This file is deliberately excluded from the default test glob. Run only on
// disposable GitHub-hosted Linux runners; never inspect or stop real workloads.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const core = require("../web/core.js");
if (
  process.platform !== "linux" ||
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.CI !== "true" ||
  process.argv[2] !== "--disposable-ci"
)
  throw Error("disposable CI runner required");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rr-ci-"));
const socket = "/var/run/docker.sock";
const docker = (...args) =>
  cp
    .execFileSync("docker", ["--host", "unix://" + socket, ...args], {
      encoding: "utf8",
      timeout: 90000,
      stdio: ["ignore", "pipe", "pipe"],
    })
    .trim();
const ids = [];
try {
  const launch = (label) => {
    const args = [
      "container",
      "run",
      "--detach",
      "--network",
      "none",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--restart",
      "no",
    ];
    if (label) args.push("--label", "org.revokeready.stop-approved=1");
    const id = docker(
      ...args,
      "busybox:1.37.0@sha256:5b0da975d434fb4475a57a353c505122dffbe8b066b7414a3a4391e20bc41028",
      "sleep",
      "180",
    );
    assert.match(id, /^[a-f0-9]{64}$/);
    ids.push(id);
    return id;
  };
  const worker = launch(true),
    decoy = launch(false);
  const w = core.fixture();
  w.mode = "incident";
  w.targets = ["A001", "A002"]; // A002 deliberately has no local execution binding
  const inventory = path.join(dir, "workspace.json"),
    bindings = path.join(dir, "bindings.json"),
    planPath = path.join(dir, "plan.json"),
    audit = path.join(dir, "audit.jsonl");
  fs.writeFileSync(inventory, JSON.stringify(w), { mode: 0o600 });
  // A mistakenly bound but unlabeled decoy must still be blocked.
  fs.writeFileSync(
    bindings,
    JSON.stringify({
      schemaVersion: 1,
      containers: [
        {
          containerId: worker,
          actorIds: ["A001"],
          coverage: "known-as-reported",
          policy: "approved",
        },
        {
          containerId: decoy,
          actorIds: ["A001"],
          coverage: "known-as-reported",
          policy: "approved",
        },
      ],
    }),
    { mode: 0o600 },
  );
  const run = (...args) =>
    cp.spawnSync(
      process.execPath,
      [path.join(__dirname, "../src/control-cli.cjs"), ...args],
      { encoding: "utf8", timeout: 90000 },
    );
  const preview = run("preview", inventory, bindings, "--socket", socket);
  assert.equal(preview.status, 0, preview.stderr);
  const p = JSON.parse(preview.stdout);
  assert.equal(
    p.rows.find((r) => r.containerId === worker).decision,
    "eligible",
    JSON.stringify(p.rows.find((r) => r.containerId === worker).observed),
  );
  assert.equal(
    p.rows.find((r) => r.containerId === decoy).decision,
    "not-enrolled",
  );
  assert.equal(
    docker("container", "inspect", "--format", "{{.State.Running}}", worker),
    "true",
  );
  assert.equal(
    docker("container", "inspect", "--format", "{{.State.Running}}", decoy),
    "true",
  );
  fs.writeFileSync(planPath, preview.stdout, { mode: 0o600 });
  // Wrong digest must not change the fixture.
  const denied = run(
    "apply",
    inventory,
    bindings,
    planPath,
    "--socket",
    socket,
    "--confirm",
    "0".repeat(64),
    "--journal",
    path.join(dir, "denied.jsonl"),
  );
  assert.equal(denied.status, 2);
  assert.equal(
    docker("container", "inspect", "--format", "{{.State.Running}}", worker),
    "true",
  );
  const applied = run(
    "apply",
    inventory,
    bindings,
    planPath,
    "--socket",
    socket,
    "--confirm",
    p.digest,
    "--journal",
    audit,
  );
  assert.equal(applied.status, 1, applied.stderr);
  const r = JSON.parse(applied.stdout);
  assert.equal(r.status, "partial");
  assert.equal(
    r.rows.find((x) => x.containerId === worker).result,
    "stop-observed",
  );
  assert.equal(
    r.rows.find((x) => x.containerId === decoy).result,
    "not-attempted",
  );
  assert.equal(r.incidentContained, false);
  assert.deepEqual(r.unmappedActors, ["A002"]);
  assert(r.grants.rows.length > 0);
  assert.equal(
    docker("container", "inspect", "--format", "{{.State.Running}}", worker),
    "false",
  );
  assert.equal(
    docker("container", "inspect", "--format", "{{.State.Running}}", decoy),
    "true",
  );
  assert.deepEqual(
    fs
      .readFileSync(audit, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l).type),
    ["approved-preview", "stop-intent", "stop-result", "final-observation"],
  );
  console.log(
    "Disposable ordinary worker stopped and independently observed; decoy untouched; external grants and unbound actor remain unresolved. Partial outcome is intentional.",
  );
} finally {
  for (const id of ids)
    try {
      docker("container", "rm", "-f", id);
    } catch {}
  fs.rmSync(dir, { recursive: true, force: true });
}
