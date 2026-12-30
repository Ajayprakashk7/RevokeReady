"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const crypto = require("node:crypto");
const { ID } = require("./containment.cjs");
const LABEL = "org.revokeready.stop-approved";
const TEMPLATE =
  '{"id":{{json .Id}},"approved":{{eq (index .Config.Labels "' +
  LABEL +
  '") "1"}},"running":{{json .State.Running}},"paused":{{json .State.Paused}},"restarting":{{json .State.Restarting}},"status":{{json .State.Status}},"started":{{json .State.StartedAt}},"restart":{{json .HostConfig.RestartPolicy.Name}},"autoRemove":{{json .HostConfig.AutoRemove}},"orchestrated":{{if or (index .Config.Labels "com.docker.swarm.service.id") (index .Config.Labels "io.kubernetes.pod.name")}}true{{else}}false{{end}}}';
function openDocker(socket) {
  if (
    process.platform === "win32" ||
    typeof socket !== "string" ||
    !path.isAbsolute(socket) ||
    /[\x00-\x1f\x7f]/.test(socket)
  )
    throw Error("local-posix-socket-required");
  const real = fs.realpathSync(socket);
  // Fail closed on URL-significant paths; the fingerprint must identify the same socket used by Docker.
  if (!/^\/[A-Za-z0-9._/-]+$/.test(real))
    throw Error("unsupported-socket-path");
  const getSocket = () => {
    const st = fs.lstatSync(real, { bigint: true });
    if (!st.isSocket() || st.isSymbolicLink())
      throw Error("socket-unavailable");
    return [st.dev.toString(), st.ino.toString()];
  };
  const initial = getSocket().join(":");
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), "rr-docker-"));
  const env = {
    PATH: process.env.PATH || "/usr/bin:/bin",
    LANG: "C",
    LC_ALL: "C",
  };
  function run(args, timeout = 8000) {
    if (getSocket().join(":") !== initial) throw Error("socket-changed");
    return cp
      .execFileSync(
        "docker",
        ["--config", cfg, "--host", "unix://" + real, ...args],
        {
          encoding: "utf8",
          env,
          timeout,
          maxBuffer: 32 * 1024,
          stdio: ["ignore", "pipe", "pipe"],
        },
      )
      .trim();
  }
  function idOnly(id) {
    if (typeof id !== "string" || !ID.test(id))
      throw Error("invalid-container-id");
    return id;
  }
  return {
    identity() {
      const d = JSON.parse(
        run(["info", "--format", '{"id":{{json .ID}},"os":{{json .OSType}}}']),
      );
      if (
        typeof d.id !== "string" ||
        !d.id.trim() ||
        d.id.length > 128 ||
        d.os !== "linux"
      )
        throw Error("unsupported-daemon");
      return crypto
        .createHash("sha256")
        .update(JSON.stringify([real, initial, d.id]))
        .digest("hex");
    },
    inspect(id) {
      return JSON.parse(
        run(["container", "inspect", "--format", TEMPLATE, idOnly(id)]),
      );
    },
    stop(id) {
      const out = run(
        [
          "container",
          "stop",
          "--signal",
          "SIGTERM",
          "--timeout",
          "10",
          idOnly(id),
        ],
        20000,
      );
      if (out !== id) throw Error("stop-acknowledgement-unexpected");
    },
    close() {
      fs.rmSync(cfg, { recursive: true, force: true });
    },
  };
}
module.exports = { openDocker, LABEL };
