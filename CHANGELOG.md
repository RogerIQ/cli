# Changelog

## 0.3.0 — 2026-05-17

### Added
- KB articles + agent + integrations + forms + beacons now use the stable
  `/api/v1/...` surface (joins projects + widget + conversations + contacts
  + webhooks already on v1). Internal routes remain as the unstable mirror.
- MCP server tools: `browse_integration_catalog`, `get_integration_install_url`,
  `disconnect_integration`. Existing tools repointed to v1.
- **Granular scopes** on API keys. In addition to coarse `read`/`write`/`admin`,
  you can now scope keys per-resource: `kb:write`, `agent:read`,
  `integrations:write`, `projects:admin`, etc. See README for the full table.
- Audit log now captures `api_key_id` on mutations. `GET /api/projects/:pid/audit-log`
  joins on `api_keys` and returns `api_key_name` + `api_key_prefix` so the
  dashboard can show which key changed what.

## 0.2.0 — 2026-05-17

### Added
- **Browser-based device authorization flow.** `rogeriq auth login` (no args)
  now opens `rogeriq.com/device?code=XXXX-XXXX`, polls for confirmation, and
  saves the API key automatically. Code is also printed to the terminal as a
  fallback for SSH / headless environments. Pass `--no-browser` to suppress
  the auto-open. `--api-key riq_xxx` still works for CI / scripting.
- KB articles + search now use the stable `/api/v1/...` surface.
- Agent status, config, respond, classify, suggest now use `/api/v1/...`.
- MCP server (`rogeriq mcp`) tools updated to point at v1 endpoints.
- Unit tests for argv parser, API client (incl. 429 auto-retry), and device
  auth flow (happy path, denied, expired, slow-down backoff).

### Fixed
- `--help` after a subcommand now correctly prints per-command help instead
  of root help.
- `--json` / `--quiet` set at the top level now propagate into subcommand
  flag parsing.
- API client now treats `retry_after: 0` as a valid retry hint (previously
  the 0 was discarded as falsy and the request did not retry).

## 0.1.0 — 2026-05-17

Initial release. 18 command groups covering conversations, contacts,
projects, knowledge base, widget, integrations, webhooks, agent, plus an
MCP server subcommand for Claude Desktop / Claude Code.
