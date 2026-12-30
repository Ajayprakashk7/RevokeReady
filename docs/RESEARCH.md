# Research and provider references (checked 2026-12-30)

## Why it matters
- [Claude connectors issue #451](https://github.com/anthropics/claude-ai-mcp/issues/451): users report provider tokens remaining valid after a client disconnect. This is a report, not a universal finding about the current service.
- [Claude connector issue #379](https://github.com/anthropics/claude-ai-mcp/issues/379): users describe reconnecting without invalidating cached credentials. Provider-side action matters.
- [MCP Inspector issue #2144](https://github.com/modelcontextprotocol/inspector/issues/2144) describes the same problem; [current Inspector docs](https://github.com/modelcontextprotocol/inspector/blob/main/clients/cli/README.md) now document revocation support. RevokeReady does NOT compete with or claim to replace this fix.
- [RFC 7009](https://www.rfc-editor.org/rfc/rfc7009) describes token revocation; HTTP success alone does not prove a specific token existed, and related-token behavior depends on the server and grant. A report must preserve uncertainty.

## Existing alternatives and differentiation
- [Pipelock](https://github.com/Cyarun/pipelock-AIfirewall) is an inline egress proxy and firewall; it controls activity through its boundary. [Janee](https://github.com/rsdouglas/janee) and [SecureWrapper](https://github.com/S07734/SecureWrapper) broker credentials and provide access controls. These are appropriate when deploying a controlled credential path.
- [OAuth Shadow AI audit](https://github.com/blackmer/oauth-shadow-ai-audit) is an offline risk dashboard for Google Workspace and Entra exports. It is an alternative for tenant-specific audits.
- Provider consoles are authoritative for their own account/grant settings. RevokeReady's narrower purpose is explicit **cross-provider incident/tabletop planning, shared use impact, and user-attested evidence tracking** across access already granted, without onboarding credentials or housing them. No claim of worldwide uniqueness, complete discovery, automated security or actual revocation.

## Provider-specific guidance
- [GitHub credential types](https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/github-credential-types); [expiration/revocation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation); [GitHub App authorization](https://docs.github.com/en/apps/using-github-apps/reviewing-and-revoking-authorization-of-github-apps). Personal OAuth, PAT, app user authorization and app installation are different; owner role and shared usage matter. Revocation of one does not necessarily eliminate other credentials.
- [Google third-party connections](https://support.google.com/accounts/answer/13533235). Removing agent-specific permission and removing the third-party account connection are different. Review the specific link and the exact scope.
- [OpenAI key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety); [project management](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform). The authorized project or org owner must handle key deletion and usage review. Revocation may disrupt shared workloads; do not enter secrets into this tool.
- [Slack app removal](https://slack.com/help/articles/360003125231-Remove-apps-and-custom-integrations-from-your-workspace). Removing an individual authorization differs from uninstalling a workspace app. Obtain proper workspace-owner authority when needed.
- [RFC 7009](https://www.rfc-editor.org/rfc/rfc7009). For a custom MCP OAuth grant, use the actual provider/issuer's supported revocation workflow; no generic endpoint guessing or arbitrary URL requests.

These links are help references, not direct action endpoints. Recheck the current provider documentation and exact identity scope before acting. Never store credentials, attempt unauthorized token use, or revoke another person's grant without authority. Revocation cannot undo previously copied data.
