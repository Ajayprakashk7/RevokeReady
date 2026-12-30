#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const { TextDecoder } = require("node:util");
const core = require("../web/core.js");
const { preview, apply } = require("./containment.cjs");
const { openDocker } = require("./docker-adapter.cjs");
function print(obj) {
  process.stdout.write(JSON.stringify(obj, null, 2) + "\n");
}
function stable(a, b) {
  return (
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeNs === b.mtimeNs &&
    a.ctimeNs === b.ctimeNs &&
    a.nlink === b.nlink
  );
}
function read(file) {
  const first = fs.lstatSync(file, { bigint: true });
  if (
    !first.isFile() ||
    first.isSymbolicLink() ||
    first.nlink !== 1n ||
    first.size > BigInt(core.limit)
  )
    throw Error("invalid-input");
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY |
      (fs.constants.O_NOFOLLOW || 0) |
      (fs.constants.O_NONBLOCK || 0),
  );
  try {
    const opened = fs.fstatSync(fd, { bigint: true });
    if (!opened.isFile() || !stable(opened, first))
      throw Error("input-changed");
    const b = Buffer.alloc(core.limit + 1);
    let n = 0;
    while (n < b.length) {
      const got = fs.readSync(fd, b, n, b.length - n, null);
      if (!got) break;
      n += got;
    }
    const after = fs.fstatSync(fd, { bigint: true });
    if (
      !stable(opened, after) ||
      !stable(after, fs.lstatSync(file, { bigint: true })) ||
      n > core.limit ||
      BigInt(n) !== after.size
    )
      throw Error("input-changed");
    return core.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, n)),
    );
  } finally {
    fs.closeSync(fd);
  }
}
function journal(file) {
  const fd = fs.openSync(file, "wx", 0o600);
  return {
    write(event) {
      fs.writeFileSync(fd, JSON.stringify(event) + "\n", { encoding: "utf8" });
      fs.fsyncSync(fd);
    },
    close() {
      fs.closeSync(fd);
    },
  };
}
const a = process.argv.slice(2);
let adapter, log;
try {
  if (a.length === 1 && a[0] === "--help") {
    console.log(
      "RevokeReady local containment (POSIX; local Docker Linux daemon)\n  preview WORKSPACE.json BINDINGS.json --socket /absolute/docker.sock\n  apply WORKSPACE.json BINDINGS.json PLAN.json --socket /absolute/docker.sock --confirm DIGEST --journal NEW.jsonl\nOutput and journal are private. Apply may stop only enrolled, approved containers. No cloud grants are revoked. Exit 0 = local observation, 1 = partial, 2 = rejected/uncertain.",
    );
  } else if (a.length === 5 && a[0] === "preview" && a[3] === "--socket") {
    const workspace = read(a[1]),
      bindings = read(a[2]);
    adapter = openDocker(a[4]);
    print(preview(workspace, bindings, adapter));
  } else if (
    a.length === 10 &&
    a[0] === "apply" &&
    a[4] === "--socket" &&
    a[6] === "--confirm" &&
    a[8] === "--journal"
  ) {
    const workspace = read(a[1]),
      bindings = read(a[2]),
      plan = read(a[3]);
    adapter = openDocker(a[5]);
    log = journal(a[9]);
    const result = apply(
      workspace,
      bindings,
      plan,
      a[7],
      adapter,
      () => new Date().toISOString(),
      (e) => log.write(e),
    );
    print(result);
    if (result.status !== "local-stop-observed") process.exitCode = 1;
  } else throw Error("invalid-command");
} catch (e) {
  process.stderr.write(
    JSON.stringify({
      status: "rejected-or-uncertain",
      notice:
        "Invalid input, changed/expired approval, local Docker unavailable, or audit error. If apply was attempted, reconcile the private journal and current container state before proceeding.",
    }) + "\n",
  );
  process.exitCode = 2;
} finally {
  try {
    if (log) log.close();
  } catch {
    process.exitCode = 2;
  }
  try {
    if (adapter) adapter.close();
  } catch {
    process.exitCode = 2;
  }
}
