#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const { TextDecoder } = require("node:util");
const core = require("../web/core.js");
const args = process.argv.slice(2);
function print(value) {
  process.stdout.write(JSON.stringify(value, null, 2) + "\n");
}
function emitError() {
  process.stderr.write(
    JSON.stringify({
      status: "rejected",
      message:
        "Invalid command, input file or inventory. No provider was contacted.",
    }) + "\n",
  );
  process.exitCode = 2;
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
function readInventory(path) {
  const first = fs.lstatSync(path, { bigint: true });
  if (
    !first.isFile() ||
    first.isSymbolicLink() ||
    first.nlink !== 1n ||
    first.size > BigInt(core.limit)
  )
    throw Error("invalid-input");
  const flags =
    fs.constants.O_RDONLY |
    (fs.constants.O_NOFOLLOW || 0) |
    (fs.constants.O_NONBLOCK || 0);
  const fd = fs.openSync(path, flags);
  try {
    const opened = fs.fstatSync(fd, { bigint: true });
    if (!opened.isFile() || !stable(first, opened))
      throw Error("input-changed");
    const b = Buffer.alloc(core.limit + 1);
    let offset = 0;
    while (offset < b.length) {
      const n = fs.readSync(fd, b, offset, b.length - offset, null);
      if (n === 0) break;
      offset += n;
    }
    const after = fs.fstatSync(fd, { bigint: true });
    const pathNow = fs.lstatSync(path, { bigint: true });
    if (
      !stable(opened, after) ||
      !stable(after, pathNow) ||
      offset > core.limit ||
      BigInt(offset) !== after.size
    )
      throw Error("input-changed");
    return core.validate(
      core.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, offset)),
      ),
    );
  } finally {
    fs.closeSync(fd);
  }
}
try {
  if (args.length === 1 && args[0] === "--version") {
    console.log("RevokeReady 1.0.0");
  } else if (args.length === 1 && args[0] === "--help") {
    console.log(
      "RevokeReady 1.0.0\n  node src/cli.cjs demo\n  node src/cli.cjs validate INVENTORY.json\n  node src/cli.cjs plan INVENTORY.json\nPlan output is always redacted. Exit 0 means the command ran, NOT that access is revoked. Exit 2 means rejected.",
    );
  } else if (args.length === 1 && args[0] === "demo") {
    print(core.redacted(core.plan(core.fixture())));
  } else if (args.length === 2 && ["validate", "plan"].includes(args[0])) {
    const s = readInventory(args[1]);
    if (args[0] === "validate")
      print({
        status: "valid-structure-only",
        mode: s.mode,
        actors: s.actors.length,
        grants: s.grants.length,
        observations: s.observations.length,
        attestation: "user-reported-only",
        notice: "Valid input is not verified access or containment.",
      });
    else print(core.redacted(core.plan(s)));
  } else emitError();
} catch {
  emitError();
}
