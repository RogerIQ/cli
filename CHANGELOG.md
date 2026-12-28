# Changelog

## 1.0.0 (not released yet)

### Fixed: 0.3.0 ignored the flags of every command

0.3.0 read the flags of a command and then dropped them without a word. Only
`--json`, `--quiet`, `--project`, `--help` and `--version` worked. If you use
0.3.0 in a script, look at what it did:

- **`conversations reply <id> "..." --internal` and `messages send ... --internal`
  sent the note to the customer.** It went out as a normal reply.
- `conversations list --status open --priority low` gave the newest
  conversations, whatever their status. A loop that resolved the result resolved
  the wrong ones.
- `keys create <name> --scopes kb:write` made a key that may read and change
  everything. Look at your keys, and revoke the ones that should be narrower.
- `agent config --mode off` printed the settings and changed nothing.
- `auth login --api-key riq_...` opened the browser. `RIQ_API_KEY` did work.
- `kb create`, `forms create`, `webhooks create` and `contacts upsert` said that a
  flag was missing.

All flags work now.

### Added

- `drafts`: list, generate, approve and discard the replies Roger drafted.
- `memory`: what Roger should always know, and notes about a customer.
- `approvals`: list, approve and reject actions that wait for a person.
- `conversations list` takes `--folder`, `--sort` and `--order`.
  `--folder waiting --sort waited` lists the customers who wait, longest first.
- `kb ingest-url <url>` with `--category` and `--status`.
- `integrations connect` takes `--config`, `--url`, `--email`, `--token`,
  `--api-key` and `--secret-key`, and connects right away. Without them it gives an
  install link, which `integrations install-url` does too.
- `mcp --remote` prints how to connect Claude Code, Claude Desktop, Cursor and
  Codex to the hosted server at `https://api.rogeriq.com/mcp`.
- `mcp` has 33 tools instead of 20, says which of them only read, and speaks
  protocol `2025-06-18`.

### Changed

- A call that gets a 429 is repeated twice at most. 0.3.0 repeated it without end
  while the wait was 30 seconds or less.
- `GET`, `PATCH`, `PUT` and `DELETE` are also repeated after a 500, 502, 503 or 504
  and after a network error. A `POST` isn't, unless there was no connection at all:
  the reply may have been sent already.
- A call stops after 30 seconds.
- New names for some flags: `--color` for `--primary-color` and `--greeting` for
  `--welcome-message` in `widget set`, `--fields` and `--fields-file` for
  `--schema` and `--schema-file` in `forms`, `--days` for `--period` in
  `analytics overview`. The old names still work. `widget set --launcher` is gone.
- A flag that the command doesn't know stops it, with exit code 1. Before, it was
  skipped, so `reply ... --internl` sent the note to the customer.
- `status` ends with the exit code of a call that failed. Before, it always ended
  with 0.

- `kb search --quiet` prints the IDs of the articles it finds. Before, it printed
  nothing.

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
