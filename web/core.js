/* RevokeReady: pure deterministic model, usable in Node and local browsers. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RevokeReady = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";
  const providers = Object.freeze({
    "github-oauth": {
      name: "GitHub OAuth authorization",
      source:
        "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation",
      action:
        "In the account’s authorized OAuth apps, locate the exact authorization and revoke it if authorized. Check whether other workflows depend on it.",
      verify:
        "Re-open the provider authorization list and independently confirm the exact authorization is absent or no longer authorized. Other tokens or keys may remain.",
    },
    "github-pat": {
      name: "GitHub personal access token",
      source:
        "https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/github-credential-types",
      action:
        "Use the owner’s correct personal access token settings (classic or fine-grained). Identify the exact key by its account-side label and revoke it if authorized.",
      verify:
        "Confirm the exact token is absent or revoked at the issuer. Organization-scoped restriction is not necessarily global revocation; inspect separately granted keys.",
    },
    "github-app-user": {
      name: "GitHub App user authorization",
      source:
        "https://docs.github.com/en/apps/using-github-apps/reviewing-and-revoking-authorization-of-github-apps",
      action:
        "Review your authorized GitHub Apps; revoke the exact user authorization if authorized. An app installation may be a separate grant.",
      verify:
        "Confirm the user authorization is absent in provider settings; inspect any app installation separately.",
    },
    "github-app-installation": {
      name: "GitHub App installation",
      source:
        "https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/github-credential-types",
      action:
        "Have the authorized installation owner review the exact app and organization or repository scope. Consider suspension or uninstall according to incident policy and shared workload impact.",
      verify:
        "Record what the installation owner observes (suspended or removed), and independently review separate user authorizations. Do not treat a client disconnect as uninstall.",
    },
    "google-third-party": {
      name: "Google third-party account access",
      source: "https://support.google.com/accounts/answer/13533235",
      action:
        "Open the correct Google Account third-party connections view; locate the exact app and link type, and remove the relevant data-access authorization with owner authority.",
      verify:
        "Re-check the exact app/link type in Google Account settings. Separate agent-specific permissions, sign-in links and other accounts may remain.",
    },
    "google-agent-permission": {
      name: "Google agent-specific permission",
      source: "https://support.google.com/accounts/answer/13533235",
      action:
        "Review the agent permission in the correct Google account. Remove the specific permission if authorized; the underlying third-party account connection may remain.",
      verify:
        "Confirm the agent permission is absent; independently review any app-account connection that still grants access.",
    },
    "openai-api-key": {
      name: "OpenAI project or organization API key",
      source:
        "https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety",
      action:
        "Have the appropriate project or organization authority identify the exact key in API key settings, revoke compromised access according to incident policy, and review usage. Coordinate replacement for authorized workloads.",
      verify:
        "Confirm the exact key is deleted/revoked in the appropriate project or organization view. Separately review service accounts and other keys; do not paste or test a compromised key here.",
    },
    "slack-user-auth": {
      name: "Slack individual app authorization",
      source:
        "https://slack.com/help/articles/360003125231-Remove-apps-and-custom-integrations-from-your-workspace",
      action:
        "In Slack app management, locate the correct workspace and the app’s individual authorization; revoke only the intended authorization with the required rights.",
      verify:
        "Review the authorized members list for that app and confirm the specific authorization is gone. The workspace installation may remain.",
    },
    "slack-workspace-app": {
      name: "Slack workspace app installation",
      source:
        "https://slack.com/help/articles/360003125231-Remove-apps-and-custom-integrations-from-your-workspace",
      action:
        "Have the workspace owner review the app installation and affected members before removing it for the workspace, according to incident policy.",
      verify:
        "Confirm the installation is no longer active in the correct workspace. Separate custom integrations and credentials may require their own review.",
    },
    "mcp-oauth-custom": {
      name: "Custom MCP OAuth grant",
      source: "https://www.rfc-editor.org/rfc/rfc7009",
      action:
        "Ask the authorized issuer administrator to identify the exact authorization and use the supported revocation method. Do not guess endpoints or submit credentials to this tool.",
      verify:
        "Use trustworthy issuer-side evidence for the exact grant and associated access; an HTTP success response or local disconnect alone is insufficient. Review derived or separate credentials.",
    },
    "entra-user-session": {
      name: "Microsoft Entra user identity and sessions",
      source:
        "https://learn.microsoft.com/en-us/entra/identity/users/users-revoke-access",
      action:
        "Authorized identity administrator reviews the exact user, blocks new sign-ins if incident policy requires, and revokes refresh tokens. Coordinate shared or break-glass identity impact.",
      verify:
        "Review sign-in block and revocation state, applicable token lifetime and independent application sessions. Existing access may persist; don't claim every session has ended.",
    },
    "entra-app-session": {
      name: "Application session independent of Entra",
      source:
        "https://learn.microsoft.com/en-us/entra/identity/users/users-revoke-access",
      action:
        "Identify the exact application account and its own sessions. Ask the authorized app owner to revoke sessions or deprovision the user as appropriate.",
      verify:
        "Verify app-side session denial or deprovisioning separately; identity-provider refresh revocation alone is not sufficient.",
    },
    "aws-access-key": {
      name: "AWS IAM long-term access key",
      source:
        "https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html",
      action:
        "Have the authorized AWS account operator identify the exact IAM key and disable or rotate it according to incident policy. Review shared services and separately issued sessions.",
      verify:
        "Confirm the exact key is inactive or removed in the correct account. Review temporary credentials and alternate principals independently.",
    },
    "aws-role-session": {
      name: "AWS IAM role temporary sessions",
      source:
        "https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html",
      action:
        "Have the authorized role owner review all consumers and revoke existing role sessions where approved. Prevent unauthorized new role assumption separately.",
      verify:
        "Review the role-session denial cutoff and trust/issuance controls. A new assumption after a revocation cutoff may still receive access.",
    },
    "other-manual": {
      name: "Other or not yet classified",
      source: "https://www.rfc-editor.org/rfc/rfc7009",
      action:
        "Identify the credential type, issuing service and responsible owner before selecting its verified official revocation workflow. The reference is generic OAuth background, not an action instruction for unknown credentials.",
      verify:
        "Obtain appropriate provider-side evidence; if the issuer or scope cannot be established, mark verification unavailable.",
    },
  });
  for (const value of Object.values(providers)) Object.freeze(value);
  const OBS = Object.freeze({
    "client-disconnected": "Client disconnected (not issuer revocation)",
    "issuer-action-reported": "Issuer-side action performed (not confirmed)",
    "issuer-absence-observed": "Issuer absence or restriction observed",
    "independent-denial-observed":
      "Independent denial evidence observed after issuer action/absence",
    "issuer-active-observed": "Issuer still reports active access",
    "verification-unavailable": "Verification unavailable / ambiguous",
    reauthorized: "Access reauthorized or grant changed",
  });
  const MODES = ["tabletop", "incident"];
  const ROLE = ["self", "workspace-admin", "provider-admin", "unknown"];
  const SCOPES = ["read", "write", "admin", "unknown"];
  const COVERAGE = ["known-as-reported", "unknown"];
  const limit = 512 * 1024;
  const fail = (code) => {
    throw new Error(code);
  };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function parse(text) {
    if (typeof text !== "string" || text.length > limit) fail("input-size");
    let i = 0,
      tokens = 0;
    const ws = () => {
      while (i < text.length && /[\x20\x09\x0d\x0a]/.test(text[i])) i++;
    };
    const string = () => {
      if (text[i] !== '"') fail("invalid-json");
      const start = i++;
      while (i < text.length) {
        const ch = text[i++];
        if (ch === '"') {
          try {
            return JSON.parse(text.slice(start, i));
          } catch {
            fail("invalid-json");
          }
        }
        if (ch === "\\") {
          if (i >= text.length) fail("invalid-json");
          i++;
        } else if (ch.charCodeAt(0) < 32) fail("invalid-json");
      }
      fail("invalid-json");
    };
    const value = (depth) => {
      if (depth > 26 || ++tokens > 35000) fail("input-complexity");
      ws();
      const ch = text[i];
      if (ch === '"') return string();
      if (ch === "{") {
        i++;
        ws();
        const out = Object.create(null);
        if (text[i] === "}") {
          i++;
          return out;
        }
        while (true) {
          ws();
          const k = string();
          if (
            own(out, k) ||
            ["__proto__", "prototype", "constructor"].includes(k)
          )
            fail("duplicate-or-reserved-key");
          ws();
          if (text[i++] !== ":") fail("invalid-json");
          out[k] = value(depth + 1);
          ws();
          if (text[i] === "}") {
            i++;
            return out;
          }
          if (text[i++] !== ",") fail("invalid-json");
        }
      }
      if (ch === "[") {
        i++;
        ws();
        const out = [];
        if (text[i] === "]") {
          i++;
          return out;
        }
        while (true) {
          out.push(value(depth + 1));
          ws();
          if (text[i] === "]") {
            i++;
            return out;
          }
          if (text[i++] !== ",") fail("invalid-json");
        }
      }
      for (const [word, val] of [
        ["true", true],
        ["false", false],
        ["null", null],
      ])
        if (text.startsWith(word, i)) {
          i += word.length;
          return val;
        }
      const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(
        text.slice(i),
      );
      if (!match) fail("invalid-json");
      i += match[0].length;
      const n = Number(match[0]);
      if (!Number.isFinite(n)) fail("invalid-json");
      return n;
    };
    const out = value(0);
    ws();
    if (i !== text.length) fail("invalid-json");
    return out;
  }
  function fields(o, keys, code) {
    if (
      !o ||
      typeof o !== "object" ||
      Array.isArray(o) ||
      Object.keys(o).length !== keys.length ||
      keys.some((k) => !own(o, k))
    )
      fail(code);
  }
  function array(x, max, code) {
    if (!Array.isArray(x) || x.length > max) fail(code);
    return x;
  }
  function one(x, options, code) {
    if (!options.includes(x)) fail(code);
    return x;
  }
  function id(s, p, code) {
    if (
      typeof s !== "string" ||
      !new RegExp(`^${p}[0-9]{3,6}$`).test(s) ||
      Number(s.slice(1)) === 0
    )
      fail(code);
    return s;
  }
  function alias(s, code) {
    if (
      typeof s !== "string" ||
      s.length < 1 ||
      s.length > 48 ||
      s !== s.trim() ||
      !/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(s) ||
      /\b(?:ghp_|gho_|ghu_|ghr_|github_pat_|sk-|sk_|xox[bp]-|ya29)/i.test(s) ||
      /[A-Za-z0-9]{21,}/.test(s)
    )
      fail(code);
    return s;
  }
  function timestamp(s, code) {
    if (
      typeof s !== "string" ||
      !/^[0-9]{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)
    )
      fail(code);
    const n = Date.parse(s);
    if (!Number.isFinite(n) || new Date(n).toISOString() !== s) fail(code);
    return s;
  }
  function unique(xs, code) {
    if (new Set(xs).size !== xs.length) fail(code);
    return xs;
  }
  function validate(x) {
    fields(
      x,
      [
        "schemaVersion",
        "mode",
        "freshHours",
        "actors",
        "grants",
        "targets",
        "observations",
      ],
      "invalid-inventory",
    );
    if (x.schemaVersion !== 1) fail("unsupported-schema");
    const mode = one(x.mode, MODES, "invalid-mode");
    if (
      !Number.isSafeInteger(x.freshHours) ||
      x.freshHours < 1 ||
      x.freshHours > 720
    )
      fail("invalid-freshness");
    const actors = array(x.actors, 200, "invalid-actors").map((a) => {
      fields(a, ["id", "label"], "invalid-actor");
      return {
        id: id(a.id, "A", "invalid-actor-id"),
        label: alias(a.label, "invalid-actor-alias"),
      };
    });
    const actorIds = new Set(
      unique(
        actors.map((a) => a.id),
        "duplicate-actor",
      ),
    );
    unique(
      actors.map((a) => a.label.toLowerCase()),
      "duplicate-actor-alias",
    );
    const grants = array(x.grants, 400, "invalid-grants").map((g) => {
      fields(
        g,
        ["id", "label", "kind", "ownerRole", "scope", "coverage", "consumers"],
        "invalid-grant",
      );
      const consumers = unique(
        array(g.consumers, 200, "invalid-consumers").map((c) => {
          if (!actorIds.has(c)) fail("unknown-consumer");
          return c;
        }),
        "duplicate-consumer",
      );
      const coverage = one(g.coverage, COVERAGE, "invalid-coverage");
      if (!consumers.length && coverage === "known-as-reported")
        fail("invalid-consumer-coverage");
      return {
        id: id(g.id, "G", "invalid-grant-id"),
        label: alias(g.label, "invalid-grant-alias"),
        kind: one(g.kind, Object.keys(providers), "invalid-provider-kind"),
        ownerRole: one(g.ownerRole, ROLE, "invalid-owner-role"),
        scope: one(g.scope, SCOPES, "invalid-scope"),
        coverage,
        consumers,
      };
    });
    const grantIds = new Set(
      unique(
        grants.map((g) => g.id),
        "duplicate-grant",
      ),
    );
    unique(
      grants.map((g) => g.label.toLowerCase()),
      "duplicate-grant-alias",
    );
    const targets = unique(
      array(x.targets, 200, "invalid-targets").map((t) => {
        if (!actorIds.has(t)) fail("unknown-target");
        return t;
      }),
      "duplicate-target",
    );
    const prev = new Map(),
      state = new Map();
    const observations = array(
      x.observations,
      2500,
      "too-many-observations",
    ).map((o) => {
      fields(o, ["grantId", "kind", "at"], "invalid-observation");
      if (!grantIds.has(o.grantId)) fail("unknown-observation-grant");
      const kind = one(o.kind, Object.keys(OBS), "invalid-observation-kind");
      const at = timestamp(o.at, "invalid-observation-time");
      const n = Date.parse(at);
      if (prev.has(o.grantId) && n < prev.get(o.grantId))
        fail("observation-time-order");
      prev.set(o.grantId, n);
      const previous = state.get(o.grantId);
      if (
        kind === "independent-denial-observed" &&
        !["issuer-absence-observed", "independent-denial-observed"].includes(
          previous,
        )
      )
        fail("observation-denial-without-absence");
      if (kind !== "client-disconnected") state.set(o.grantId, kind);
      return { grantId: o.grantId, kind, at };
    });
    return {
      schemaVersion: 1,
      mode,
      freshHours: x.freshHours,
      actors,
      grants,
      targets,
      observations,
    };
  }
  function blank(mode = "tabletop") {
    return validate({
      schemaVersion: 1,
      mode,
      freshHours: 24,
      actors: [],
      grants: [],
      targets: [],
      observations: [],
    });
  }
  function appendObservation(state, o) {
    const s = validate(state);
    return validate({ ...s, observations: [...s.observations, o] });
  }
  function rowState(obs, asOf, ageHours) {
    if (!obs.length) return { status: "unrecorded", ageHours: null };
    if (obs.some((o) => Date.parse(o.at) > asOf))
      return { status: "future-observation", ageHours: null };
    let last = obs.findLast((o) => o.kind !== "client-disconnected");
    if (!last) return { status: "client-only", ageHours: null };
    const age = (asOf - Date.parse(last.at)) / 3600000;
    const map = {
      "issuer-action-reported": "issuer-action-reported",
      "issuer-absence-observed": "issuer-absence-reported",
      "independent-denial-observed": "denial-reported",
      "issuer-active-observed": "active-reported",
      "verification-unavailable": "unknown",
      reauthorized: "reauthorized",
    };
    if (
      ["issuer-absence-observed", "independent-denial-observed"].includes(
        last.kind,
      ) &&
      age > ageHours
    )
      return { status: "stale", ageHours: Math.floor(age) };
    // Denial does not renew the issuer absence observation. Both must be fresh.
    if (last.kind === "independent-denial-observed") {
      const origin = obs.findLast((o) => o.kind === "issuer-absence-observed");
      if (!origin || (asOf - Date.parse(origin.at)) / 3600000 > ageHours)
        return {
          status: "stale",
          ageHours: Math.floor(
            (asOf - Date.parse(origin?.at ?? last.at)) / 3600000,
          ),
        };
    }
    return { status: map[last.kind], ageHours: Math.floor(age) };
  }
  function plan(input, now = new Date().toISOString()) {
    const s = validate(input);
    const asOf = Date.parse(timestamp(now, "invalid-report-time"));
    const targets = new Set(s.targets);
    const rows = [];
    for (const g of s.grants) {
      const matched = g.consumers.filter((c) => targets.has(c)),
        outside = g.consumers.filter((c) => !targets.has(c));
      if (!targets.size) continue;
      if (!matched.length && g.coverage !== "unknown") continue;
      const relation = !matched.length
        ? "unmapped"
        : outside.length
          ? "shared"
          : g.coverage === "unknown"
            ? "targeted-unknown"
            : "targeted";
      const obs = s.observations.filter((o) => o.grantId === g.id);
      const evidence = rowState(obs, asOf, s.freshHours);
      rows.push({
        grantId: g.id,
        label: g.label,
        kind: g.kind,
        ownerRole: g.ownerRole,
        scope: g.scope,
        relation,
        targetCount: matched.length,
        otherCount: outside.length,
        otherConsumers: outside,
        unknownConsumers: g.coverage === "unknown",
        requiresImpactReview:
          relation !== "targeted" || g.ownerRole === "unknown",
        ...evidence,
        observations: obs.length,
      });
    }
    const priority = { admin: 0, unknown: 1, write: 2, read: 3 };
    rows.sort(
      (a, b) =>
        priority[a.scope] - priority[b.scope] ||
        a.grantId.localeCompare(b.grantId),
    );
    const mapped = rows.filter((r) => r.targetCount > 0);
    const allMappedRecentIssuerObservations =
      mapped.length > 0 &&
      mapped.every((r) =>
        ["issuer-absence-reported", "denial-reported"].includes(r.status),
      );
    const unmappedTargets = s.targets.filter(
      (a) => !s.grants.some((g) => g.consumers.includes(a)),
    );
    const unknownCoverage =
      !targets.size ||
      !mapped.length ||
      unmappedTargets.length > 0 ||
      rows.some((r) => r.unknownConsumers || r.relation === "unmapped");
    return {
      schemaVersion: 1,
      mode: s.mode,
      asOf: now,
      freshHours: s.freshHours,
      attestation: "user-reported-only",
      coverage:
        !targets.size || !mapped.length
          ? "unassessed"
          : unknownCoverage
            ? "declared-with-gaps"
            : "declared-only",
      unknownCoverage,
      unmappedTargets,
      selectedTargets: s.targets.length,
      rows,
      allMappedRecentIssuerObservations,
      notice:
        "Only declared grants are assessed. No issuer has been contacted. Observations are user reports, not proof of containment; previously copied data and unrecorded access remain outside scope.",
    };
  }
  function redacted(p) {
    return {
      schemaVersion: 1,
      mode: p.mode,
      asOf: p.asOf,
      freshHours: p.freshHours,
      attestation: p.attestation,
      coverage: p.coverage,
      unknownCoverage: p.unknownCoverage,
      unmappedTargets: p.unmappedTargets.length,
      selectedTargets: p.selectedTargets,
      allMappedRecentIssuerObservations: p.allMappedRecentIssuerObservations,
      rows: p.rows.map((r, i) => ({
        ordinal: i + 1,
        kind: r.kind,
        ownerRole: r.ownerRole,
        scope: r.scope,
        relation: r.relation,
        targetCount: r.targetCount,
        otherCount: r.otherCount,
        unknownConsumers: r.unknownConsumers,
        requiresImpactReview: r.requiresImpactReview,
        status: r.status,
        ageHours: r.ageHours,
        observations: r.observations,
      })),
      notice: p.notice,
    };
  }
  function fixture() {
    return validate({
      schemaVersion: 1,
      mode: "tabletop",
      freshHours: 24,
      actors: [
        { id: "A001", label: "Research Agent" },
        { id: "A002", label: "Build Worker" },
      ],
      grants: [
        {
          id: "G001",
          label: "Shared repository access",
          kind: "github-oauth",
          ownerRole: "self",
          scope: "write",
          coverage: "known-as-reported",
          consumers: ["A001", "A002"],
        },
        {
          id: "G002",
          label: "Research project key",
          kind: "openai-api-key",
          ownerRole: "provider-admin",
          scope: "admin",
          coverage: "known-as-reported",
          consumers: ["A001"],
        },
        {
          id: "G003",
          label: "Unmapped tool authorization",
          kind: "mcp-oauth-custom",
          ownerRole: "unknown",
          scope: "unknown",
          coverage: "unknown",
          consumers: [],
        },
        {
          id: "G004",
          label: "Build workspace access",
          kind: "slack-user-auth",
          ownerRole: "self",
          scope: "read",
          coverage: "known-as-reported",
          consumers: ["A002"],
        },
      ],
      targets: ["A001"],
      observations: [],
    });
  }
  return Object.freeze({
    parse,
    validate,
    blank,
    appendObservation,
    plan,
    redacted,
    fixture,
    providers,
    OBS,
    ROLE: Object.freeze(ROLE),
    SCOPES: Object.freeze(SCOPES),
    COVERAGE: Object.freeze(COVERAGE),
    limit,
  });
});
