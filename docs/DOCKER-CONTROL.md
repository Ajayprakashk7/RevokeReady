# Local emergency containment adapter

**A stop is a local observation, not incident closure.** This adapter targets explicitly pre-enrolled normal application or AI workloads managed by an existing local Docker Engine running Linux containers. It is not a universal process killer, EDR, firewall, identity service or remote SOAR agent. The browser only plans and exports; there is no web-to-Docker bridge.

## Prepare before an incident

1. Perform a dependency and criticality review with your system owner. Preserve a separate administrator channel, logs and business-critical services. Never put Docker socket access inside an agent/workload. This tool does not install or start Docker, ask for sudo, discover credentials, disable operating-system defenses, or run against Docker TCP/SSH contexts.
2. The authorized administrator creates any *new* managed container with label `org.revokeready.stop-approved=1`, Docker restart policy `no`, and no automatic removal. This is a creation-time authorization signal, not proof of permission or a security boundary. Do not modify live production containers just to enroll them; use normal controlled deployment and change management. Do not enroll critical infrastructure or an external orchestrator's objects. The adapter refuses known Swarm/Kubernetes labels and unsafe Docker lifecycle settings.
3. In the browser, start a new incident workspace, declare **all known** actors (apps/services/agents), grants and consumers, select one or all incident targets, and save the private JSON. Keep the source of truth outside the potentially compromised system.
4. Create a separate private binding file (example with invented ID):

```json
{
  "schemaVersion": 1,
  "containers": [{
    "containerId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "actorIds": ["A001"],
    "coverage": "known-as-reported",
    "policy": "approved"
  }]
}
```

Use a full 64-character lowercase Docker object ID, **not** a name or short ID. Every actor sharing the container must be included in its binding; unknown sharing uses `coverage: "unknown"` and protected workloads use `policy: "protected"`. Only targets with complete-as-reported scope, approved policy and actual Docker opt-in label are eligible. No container is selected merely because it is running.

## Review then stop

Node.js 22+; Linux and POSIX Docker Desktop/local daemon are the intended platforms, Windows named pipes/remote contexts are not supported. Use an explicit existing local UNIX socket path containing only ordinary ASCII path characters, approved by the operator, e.g. `/var/run/docker.sock` on a Linux host. Work only from a trusted administrator machine and trusted Docker binary; Docker access is powerful. The command requests fixed fields from Docker but the Docker CLI internally receives container inspection data.

```sh
umask 077
node src/control-cli.cjs preview workspace.private.json bindings.private.json \
  --socket /var/run/docker.sock > plan.private.json
```

Inspect the private JSON: exact container IDs, actors, eligibility, current observation, unbound actors, manual grant plan and digest. Preview alone does not stop any container. It also never performs account changes or accesses a remote provider. If you approve the exact listed stop operations, copy the digest manually into the next command within five minutes:

```sh
node src/control-cli.cjs apply workspace.private.json bindings.private.json plan.private.json \
  --socket /var/run/docker.sock --confirm REVIEWED_DIGEST \
  --journal incident.private.jsonl > receipt.private.json
```

The journal path must not already exist. No interactive prompts on this command; explicit `apply`, current inputs, reviewed digest and new journal are required. Digest is **not** a signature or security authorization; the responsible administrator makes the decision. The CLI re-reads the approved inventory and bindings, rechecks the daemon, full IDs, metadata and restarts before any action and again before each stop; it checks observed stopped containers again at batch end. Observations are sequential, not a simultaneous isolation proof. It requests SIGTERM with a 10-second grace followed by Docker's configured forcible stop behavior. Do not run this if preserving volatile evidence is more important than stopping the service. A Docker error/timeout may still have triggered a stop, so inspect the recorded state. Closing the terminal cannot cancel already issued actions.

## Interpret the evidence

- `local-stop-observed` means only the explicitly selected local runtime rows were observed stopped (no unresolved local target). **It never means the incident is contained.** Absent/missing records cannot prove stop.
- `partial` includes protected/shared/unknown scope, unbound actors, lifecycle barriers, failed stop/verification, or audit failure. Investigate them with the responsible operator. A successful selected-container stop can still be a partial result.
- `rejected-or-uncertain` means no reliable receipt is available. Reconcile the journal and native state; do not blindly retry. The preview digest expires and can change if an invocation, daemon or inventory changes.
- JSON output contains private identifiers. Keep it local. A redacted browser grant plan is a different file; it deliberately omits aliases and IDs. The JSONL journal contains private stop intent and per-attempt result, fsynced before and after the action. It is unsigned and not a tamper-proof log; copy to authorized secure evidence storage.
- Exit codes: preview 0 = preview succeeded, apply 0 = local observations only, apply 1 = partial, 2 = invalid/uncertain. Do not use shell exit 0 as authorization or proof of revocation.
- Independently check the selected workloads, external restart controllers and remote jobs. Revoke provider grants through their authorized consoles. Do not test a compromised key. If a daemon, host or administrator is untrusted, use a separate EDR/control plane.

## Restore only after incident review

No automatic restore/start/re-authorize action is provided. The authorized system owner must verify scope, eradicate persistence, rotate/revoke affected credentials as appropriate and follow normal change control. Confirm control-plane identity, external jobs and access, then restore from known-good state. Neither this tool nor Docker can undo data already copied.

## Platform and scope boundaries

The reference lab uses only ordinary sleeping containers on a disposable Linux CI runner with a separate untouched decoy. No production systems or real credentials are used. Docker containers can have host mounts, remote services and alternate control channels; stopping the container does not recover data, end network access of other processes, prevent a new container, revoke OAuth/API keys, or cancel server-side operations. Do not run against live systems without the owner's permission. See [broader design and roadmap](CONTAINMENT-DESIGN.md).
