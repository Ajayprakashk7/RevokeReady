# RevokeReady

**Disconnect is not revocation.**

RevokeReady is a private, portable incident-response workspace for application, service and AI access. It helps a person or small team map applications, AI agents and other workloads to specific authorization grants, see which grants are shared, prepare a provider-side response, and distinguish manual observations of issuer access from merely disconnecting a client.

**The browser does not revoke accounts or credentials, scan your computer, or certify security.** The separately invoked [local Docker containment CLI](docs/DOCKER-CONTROL.md) can stop explicitly enrolled containers after preview and confirmation. It never revokes cloud access. No credentials, backend server, API calls, login, telemetry or dependency installation are required for the browser workspace. It is MIT-licensed and independently maintained, not affiliated with named providers.

![Actual RevokeReady desktop with synthetic incident drill](docs/images/revokeready-demo.png)

## Why this exists

There are documented reports of [MCP authorizations surviving connector disconnect](https://github.com/anthropics/claude-ai-mcp/issues/451) and of [credential replacement not invalidating cached OAuth grants](https://github.com/anthropics/claude-ai-mcp/issues/379). OAuth revocation is [issuer-specific](https://www.rfc-editor.org/rfc/rfc7009), and Google explicitly distinguishes removing agent permission from severing an app connection. Provider consoles, secret brokers and inline firewalls already exist; this project complements them with a no-credentials, cross-provider **incident planning and manually attested evidence workspace**. See [research and alternatives](docs/RESEARCH.md). There is no claim that every access path can be discovered or controlled by one tool.

## Use it in 60 seconds

1. Download the [release ZIP](https://github.com/Ajayprakashk7/RevokeReady/releases), verify its SHA-256 digest, and extract it to a local folder you trust. Alternatively clone the repository.
2. Open `web/index.html` directly in your browser. It works with no server or network. Do not host private data on a public server.
3. Press **Load sample drill** to explore a wholly fictional example. The Research Agent shares repository access with a Build Worker and has its own project key. There is also an unmapped OAuth grant. No actual accounts are present.
4. Select one actor or use **Select all for preview**. The response plan exposes shared consumers and unclear mappings, orders grants by declared scope, and provides official provider guidance. No account action is taken.
5. Practice by recording an observation. A local disconnect is distinct from issuer action, observed issuer absence/restriction, and independent denial evidence. Practice is visibly labeled tabletop; a real incident requires a fresh workspace. Only record evidence you actually possess; never test a compromised token solely to fill the ledger.
6. Save private JSON explicitly if you need to continue later, or export the separately redacted plan for review. Import the private JSON into the same application. Review redacted files before sharing; they still contain provider/risk metadata.

![Actual plan display showing shared grants and unknown mapping](docs/images/revokeready-plan.png)

### Supported guidance (15 grant types)

GitHub OAuth authorization, personal access token, GitHub App user authorization, GitHub App installation; Google third-party connection and agent permission; OpenAI project/organization API key; Slack individual authorization and workspace installation; custom MCP OAuth; Microsoft Entra user identity/refresh sessions and separate application sessions; AWS IAM long-term keys and role temporary sessions; and other manually classified grants. The tool links only to fixed official documentation, not remote action endpoints. Consult the current provider guidance and verify account, issuer, ownership and scope before any manual action. Do not assume a restriction at one organization or an app removal invalidates separate credentials.

## Browser workspace

- Actor and grant inventory, with explicit multiple-consumer mapping.
- Selected-actor plan: targeted grants, shared grants, incomplete and unmapped grants. An unknown consumer remains a coverage gap even if every known grant has a recent observation.
- Provider authority and declared privilege, prioritised by `admin`, `unknown`, `write`, then `read`. This is a review order, not a validated risk severity ranking.
- Immutable-in-UI observed grant records; no in-place edits once observations exist. Start a new scenario or add a separately identified grant if identity changes. A later reauthorization, active observation, unknown result or new issuer action invalidates older observations. Independent denial cannot renew a stale issuer observation.
- A local review freshness window (1–720 hours), future-time detection, and separate tabletop/incident modes. No provider verification performed by the app.
- Strict, bounded import validation; user-confirmed private export and reset; safe redacted output (no aliases or internal IDs); in-memory state only. No localStorage, cookies or background jobs.
- Responsive layout for desktop and narrow screens. See [security and limits](SECURITY.md).

## CLI (optional)

Node.js 22+ only; no runtime package installation. Use the CLI on the extracted release or source tree:

```sh
node src/cli.cjs --help
node src/cli.cjs demo
node src/cli.cjs validate examples/tabletop.json
node src/cli.cjs plan examples/tabletop-with-observations.json
```

`demo` and `plan` emit redacted JSON, never aliases. `validate` confirms structure only. Code `0` means the command ran, **not** that access has been revoked. Code `2` means invalid command, unsupported input or incomplete file read. Output is intentionally generic on errors; raw input is never printed. Use only approved local files. The CLI refuses symlinks, hardlinks and non-files; reads are bounded and checked against file metadata (not a guarantee against all hostile filesystem races).

The demonstration evidence timestamps are fictional and fixed; running it later may correctly report stale observations. [`examples/redacted-plan.json`](examples/redacted-plan.json) is a reproducible expected report at the fixed example evaluation time, not a live account check.

### JSON contract

Private workspace exports have `schemaVersion`, `mode`, `freshHours`, `actors`, `grants`, `targets`, `observations`. All fields, types, enums and references are validated. IDs are `A` or `G` followed by 3–6 digits; aliases must be short ASCII pseudonyms and should never contain an actual secret. Known credential-shaped labels and long unbroken tokens are rejected, but this is not a secret scanner. Scope and consumer coverage are explicitly user-declared. Observations use fixed kinds and UTC ISO timestamps and are ordered per grant. Imported files are unsigned editable records, **not** tamper-proof evidence. Maximum 200 actors, 400 grants, 2,500 observations, 512 KiB input, bounded JSON nesting. See the [design contract](docs/DESIGN.md) and examples.

## Emergency containment extension

[Read the full operational guide](docs/DOCKER-CONTROL.md) and [production roadmap and competitor research](docs/CONTAINMENT-DESIGN.md). Local stoppage, identity revocation, endpoint isolation and remote job cancellation are separate control planes. Unmapped actors and unverified grants stay visible.

## Verify and contribute

```sh
npm ci --ignore-scripts
npm run check
npx playwright install chromium
node tests/browser.cjs
```

Playwright, axe-core and Prettier are pinned **development-only** dependencies for browser testing, automated accessibility checks and formatting. The tested desktop fixture had no axe WCAG 2.1 A/AA violations; this does not certify accessibility for every state or browser. Browser workspace and CLI have no runtime dependencies. Native macOS Chromium testing uses an isolated headless browser profile and a synthetic fixture. [Actual narrow-screen demo](docs/images/revokeready-mobile.png). CI tests the CLI/core on Windows, Linux and macOS with Node 22 and 24, plus a local-file Chromium workflow on Linux. No real provider access, private credentials, external users or whole-incident containment outcomes have been tested or certified. The separate Docker test uses disposable synthetic containers. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

Do not use this project to stop another person's workloads or revoke or access their accounts. Obtain the required ownership/administrative authority before real incident actions. Revocation cannot undo data already copied.
