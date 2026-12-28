# Using `rogeriq` from AI agents

This document describes how to drive the RogerIQ CLI (`v1.0.0`) from an AI agent
(Claude, GPT, Codex, Cursor, internal tooling). The CLI is built for headless use:
no interactive prompts when env vars are set, machine-readable output,
structured error codes, a local stdio MCP server, and hosted Remote Streamable HTTP MCP.

## Setup

```bash
export RIQ_API_KEY=riq_xxx       # required
export RIQ_PROJECT_ID=prj_xxx    # default project (per-command --project overrides)
export RIQ_ORG_ID=org_xxx        # for org-level commands (orgs, projects, keys)
```

The CLI never prompts when these are set. `rogeriq auth login --api-key`
also works for one-time setup without a browser.

**Do not** invoke `rogeriq auth login` without `--api-key` from an agent —
the no-args form starts the browser-based device flow and will block for
up to 10 minutes waiting for a human to confirm. Use `--api-key` or env
vars instead.

## Output contract

- Stdout = data. Stderr = logs and errors.
- JSON output is auto-enabled when stdout is not a TTY (most subprocess
  invocations), so agents always get JSON by default. Pass `--json` to
  force it explicitly.
- Errors print to stderr as JSON when in JSON mode:

  ```json
  { "error": "Conversation not found",
    "code": "RESOURCE_NOT_FOUND",
    "request_id": "req_abc123",
    "status_code": 404 }
  ```

- Exit codes:

  | Code | Meaning              |
  |------|----------------------|
  | 0    | Success              |
  | 1    | User / usage error   |
  | 2    | API error            |
  | 3    | Auth error           |
  | 4    | Rate-limited (after retry exhausted) |

  Branch on `code` for fine-grained behavior; on exit code for
  retry/abort decisions.

- Rate limits: the API returns `X-RateLimit-Remaining` headers and on 429
  the CLI auto-retries with bounded jittered backoff. Agents don't need to
  handle 429 manually for short waits.
- After a 5xx or a broken connection the CLI repeats everything but a POST:
  a reply may have been sent already, so look at the conversation before you
  send it again.

## Three ways to use RogerIQ from an agent

### 1) Hosted Remote MCP (Streamable HTTP — zero local install)

Connect Claude Code, Claude Desktop, Cursor or Codex directly to the hosted MCP
endpoint `https://api.rogeriq.com/mcp`, with an API key or by signing in:

```bash
# Print how to connect each of them
rogeriq mcp --remote
# or
rogeriq mcp config
```

**Claude Code one-liner:**

```bash
claude mcp add --transport http rogeriq https://api.rogeriq.com/mcp \
  --header "Authorization: Bearer $RIQ_API_KEY"
```

**Codex one-liner:**

```bash
codex mcp add rogeriq --url https://api.rogeriq.com/mcp
```

It opens the browser to sign in. To use a key instead, add
`--bearer-token-env-var RIQ_API_KEY`.

**Claude Desktop** takes no key, and its config file is only for servers that run
on the computer. Open <https://claude.ai/customize/connectors>, press **Add**, then
**Add custom connector**, paste `https://api.rogeriq.com/mcp` and sign in.

**Cursor**, in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "rogeriq": {
      "url": "https://api.rogeriq.com/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_RIQ_API_KEY"
      }
    }
  }
}
```

### 2) Local stdio MCP (`rogeriq mcp`)

Run `rogeriq mcp` as a local MCP server (JSON-RPC 2.0 over stdio, protocol
`2025-06-18`) with tool annotations (`readOnlyHint`, `destructiveHint`,
`idempotentHint`):

```json
{
  "mcpServers": {
    "rogeriq": {
      "command": "rogeriq",
      "args": ["mcp"],
      "env": {
        "RIQ_API_KEY": "riq_xxx",
        "RIQ_PROJECT_ID": "prj_xxx",
        "RIQ_ORG_ID": "org_xxx"
      }
    }
  }
}
```

Run `rogeriq mcp list-tools` for the full tool list, input schemas, and annotations.

### 3) Shell out to `rogeriq`

Best for any agent harness that can invoke commands and read stdout:

```bash
# Conversations & AI agent
rogeriq conversations list --folder waiting --sort waited --json   # longest wait first
rogeriq conversations list --status open --priority high --json
rogeriq conversations reply con_xxx "On it — checking now."
rogeriq agent models
rogeriq agent config --mode copilot --tone concise --persona "Senior support engineer"
rogeriq agent knowledge-map
rogeriq agent respond con_xxx

# AI drafts (human-in-the-loop review)
rogeriq drafts list con_xxx
rogeriq drafts generate con_xxx
rogeriq drafts approve con_xxx drf_xxx
rogeriq drafts discard con_xxx drf_xxx

# Project & customer memory
rogeriq memory list --status active
rogeriq memory add --title "Refund window" --content "30 days from delivery" --category billing
rogeriq memory delete mem_xxx
rogeriq memory customer cnt_xxx
rogeriq memory add-note cnt_xxx --note "Prefers email updates"

# Pending AI action approvals
rogeriq approvals list --status pending
rogeriq approvals approve act_xxx
rogeriq approvals reject act_xxx --reason "Exceeds refund policy"

# Knowledge base
rogeriq kb create --title "Refund policy" --content-file refund.md --category billing --status published
rogeriq kb ingest-url https://docs.example.com/returns --category billing --status published
rogeriq kb search "how to refund"

# Widget, forms, analytics, integrations
rogeriq widget set --theme dark --color "#2563EB" --position bottom-right --title "Support" --greeting "How can we help?"
rogeriq forms create --name "Contact us" --fields '[{"type":"email","label":"Email","required":true}]'
rogeriq analytics overview --days 30
rogeriq integrations connect medusa --url https://store.example.com --api-key sk_xxx
rogeriq integrations connect stripe --secret-key sk_live_xxx
```

## Common workflows

### Triage queue

```bash
# List open tickets and classify each
for id in $(rogeriq conversations list --status open --quiet); do
  rogeriq agent classify "$id"
done
```

### Copilot draft review loop

```bash
rogeriq drafts generate con_xxx
rogeriq drafts list con_xxx
rogeriq drafts approve con_xxx drf_xxx
```

### Ingest docs into KB

```bash
rogeriq kb ingest-url https://docs.example.com/getting-started --status published
rogeriq kb crawl https://docs.example.com
rogeriq kb crawl status crawl_xxx
```

### Wire a webhook to your own system

```bash
rogeriq webhooks create \
  --url https://yourapp.com/rogeriq-hook \
  --events 'conversation.*,message.created'
rogeriq webhooks test wh_xxx
rogeriq webhooks deliveries wh_xxx
```

## Project switching

Many agents work across multiple projects. Either:

- Set `RIQ_PROJECT_ID` per shell command:
  ```bash
  RIQ_PROJECT_ID=prj_a rogeriq conversations list
  RIQ_PROJECT_ID=prj_b rogeriq conversations list
  ```
- Or pass `--project prj_xxx`:
  ```bash
  rogeriq conversations list --project prj_a
  ```

## Safety

- Destructive commands (`projects delete`, `keys revoke`, `kb delete`, `memory delete`, `approvals reject`, `drafts discard`)
  do **not** prompt. Build confirmation into your agent if needed.
- API keys are scoped (`read` / `write` / `admin` or granular `resource:read|write`). Give agents a
  least-privilege key.
- All actions are audited server-side with the API key id.

## Discoverability

- `rogeriq --help` lists commands.
- `rogeriq <group>` lists subcommands.
- `rogeriq <group> <cmd> --help` shows flags + examples.
- `rogeriq mcp list-tools` dumps all MCP tool schemas + annotations.
- OpenAPI spec: `GET /api/v1/openapi.json`.
