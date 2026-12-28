import { ApiClient } from "../lib/api-client.js";
import { logInfo } from "../lib/output.js";
import type { CommandGroup } from "./index.js";

/**
 * RogerIQ MCP server (stdio transport, JSON-RPC 2.0) + remote Streamable HTTP config helper.
 *
 * Spec: https://modelcontextprotocol.io/specification/2025-06-18
 *
 * Local stdio mode:
 *   "mcpServers": {
 *     "rogeriq": {
 *       "command": "rogeriq",
 *       "args": ["mcp"],
 *       "env": { "RIQ_API_KEY": "riq_...", "RIQ_PROJECT_ID": "prj_..." }
 *     }
 *   }
 *
 * Hosted remote Streamable HTTP mode:
 *   Run `rogeriq mcp --remote` or `rogeriq mcp config` for ready-to-paste client configs
 *   pointing at https://api.rogeriq.com/mcp.
 */

export const MCP_PROTOCOL_VERSION = "2025-06-18";
export const MCP_SERVER_VERSION = "1.0.0";
export const REMOTE_MCP_URL = "https://api.rogeriq.com/mcp";

export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: ToolAnnotations;
  call: (client: ApiClient, args: Record<string, unknown>) => Promise<unknown>;
}

const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
};

const WRITE_NON_IDEMPOTENT: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
};

const WRITE_IDEMPOTENT: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
};

const DESTRUCTIVE_IDEMPOTENT: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
};

export const mcpTools: McpTool[] = [
  {
    name: "list_conversations",
    description: "List support conversations (tickets) for the current project. Filter by status, priority, channel, contact, or free-text query.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["open", "pending", "snoozed", "resolved", "closed", "spam"] },
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        channel: { type: "string" },
        contact_id: { type: "string" },
        q: { type: "string", description: "Free-text search" },
        limit: { type: "number", default: 50 },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      for (const k of ["status", "priority", "channel", "contact_id", "q", "limit"] as const) {
        const v = args[k];
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/conversations?${qs}`);
      return res.raw;
    },
  },
  {
    name: "get_conversation",
    description: "Fetch a single conversation with its recent messages.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/conversations/${args["id"]}`);
      return res.raw;
    },
  },
  {
    name: "reply_to_conversation",
    description: "Send a reply message on a conversation. Set is_internal=true for an internal note that the customer cannot see.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        conversation_id: { type: "string" },
        content: { type: "string" },
        is_internal: { type: "boolean", default: false },
      },
      required: ["conversation_id", "content"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/messages`,
        { content: args["content"], is_internal: args["is_internal"] === true },
      );
      return res.raw;
    },
  },
  {
    name: "update_conversation",
    description: "Update a conversation's status, priority, assignee, or tags.",
    annotations: WRITE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        status: { type: "string", enum: ["open", "pending", "snoozed", "resolved", "closed"] },
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        assigned_to: { type: "string", description: "User ID to assign the conversation to" },
        tags: { type: "array", items: { type: "string" } },
        subject: { type: "string" },
      },
      required: ["id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const { id, ...body } = args;
      const res = await client.patch<unknown>(`/api/v1/projects/${pid}/conversations/${id}`, body);
      return res.raw;
    },
  },
  {
    name: "list_contacts",
    description: "List contacts (customers) for the current project.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string" },
        email: { type: "string" },
        external_id: { type: "string" },
        limit: { type: "number", default: 50 },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      for (const k of ["q", "email", "external_id", "limit"] as const) {
        const v = args[k];
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/contacts?${qs}`);
      return res.raw;
    },
  },
  {
    name: "upsert_contact",
    description: "Create or update a contact, keyed by email or external_id.",
    annotations: WRITE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        email: { type: "string" },
        name: { type: "string" },
        phone: { type: "string" },
        external_id: { type: "string" },
        company: { type: "string" },
        metadata: { type: "object" },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(`/api/v1/projects/${pid}/contacts`, args);
      return res.raw;
    },
  },
  {
    name: "search_knowledge_base",
    description: "Search the project's knowledge base for relevant articles.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { q: { type: "string" } },
      required: ["q"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/kb/search?q=${encodeURIComponent(String(args["q"]))}`);
      return res.raw;
    },
  },
  {
    name: "list_kb_articles",
    description: "List knowledge base articles.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/kb/articles`);
      return res.raw;
    },
  },
  {
    name: "create_kb_article",
    description: "Add a new article to the knowledge base.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        content: { type: "string", description: "Markdown body" },
        category: { type: "string", description: "Article category name" },
        status: { type: "string", enum: ["draft", "published"] },
      },
      required: ["title", "content"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body: Record<string, unknown> = {
        title: args["title"],
        content: args["content"],
      };
      const category = args["category"] ?? args["category_id"];
      if (category !== undefined && category !== null && String(category) !== "") {
        body["category"] = String(category);
      }
      if (args["status"] !== undefined) body["status"] = args["status"];
      if (args["is_public"] !== undefined) body["is_public"] = args["is_public"];
      const res = await client.post<unknown>(`/api/v1/projects/${pid}/kb/articles`, body);
      return res.raw;
    },
  },
  {
    name: "agent_respond",
    description: "Ask the AI agent to draft and send a response on a conversation.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { conversation_id: { type: "string" } },
      required: ["conversation_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(`/api/v1/projects/${pid}/agent/respond`, args);
      return res.raw;
    },
  },
  {
    name: "list_drafts",
    description: "List pending AI-generated drafts for a conversation.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { conversation_id: { type: "string" } },
      required: ["conversation_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts`,
      );
      return res.raw;
    },
  },
  {
    name: "generate_draft",
    description: "Generate a new AI reply draft for a conversation without sending it.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { conversation_id: { type: "string" } },
      required: ["conversation_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts/generate`,
      );
      return res.raw;
    },
  },
  {
    name: "approve_draft",
    description: "Approve and send a pending AI draft on a conversation.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        conversation_id: { type: "string" },
        draft_id: { type: "string" },
        edited_content: { type: "string", description: "Optional edited reply text to send instead" },
      },
      required: ["conversation_id", "draft_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body: Record<string, unknown> = {};
      if (args["edited_content"] !== undefined) body["edited_content"] = args["edited_content"];
      const res = await client.post<unknown>(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts/${args["draft_id"]}/approve`,
        body,
      );
      return res.raw;
    },
  },
  {
    name: "discard_draft",
    description: "Discard a pending AI draft on a conversation.",
    annotations: DESTRUCTIVE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        conversation_id: { type: "string" },
        draft_id: { type: "string" },
      },
      required: ["conversation_id", "draft_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts/${args["draft_id"]}/discard`,
      );
      return res.raw;
    },
  },
  {
    name: "list_project_memory",
    description: "List project memory entries that guide the AI agent.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["active", "pending", "all"] },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      if (args["status"] !== undefined && args["status"] !== null) {
        qs.set("status", String(args["status"]));
      }
      const suffix = qs.toString() ? `?${qs}` : "";
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/memory${suffix}`);
      return res.raw;
    },
  },
  {
    name: "add_project_memory",
    description: "Add a new project memory entry for the AI agent.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        content: { type: "string" },
        category: { type: "string" },
      },
      required: ["title", "content"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body: Record<string, unknown> = {
        title: args["title"],
        content: args["content"],
      };
      if (args["category"] !== undefined) body["category"] = args["category"];
      const res = await client.post<unknown>(`/api/v1/projects/${pid}/memory`, body);
      return res.raw;
    },
  },
  {
    name: "get_customer_memory",
    description: "Retrieve customer memory (preferences, context, notes) for a contact.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { contact_id: { type: "string" } },
      required: ["contact_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(
        `/api/v1/projects/${pid}/contacts/${args["contact_id"]}/memory`,
      );
      return res.raw;
    },
  },
  {
    name: "list_approvals",
    description: "List pending or historical AI action approvals (refunds, credits, custom actions).",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["pending", "executed", "rejected", "all"] },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      if (args["status"] !== undefined && args["status"] !== null) {
        qs.set("status", String(args["status"]));
      }
      const suffix = qs.toString() ? `?${qs}` : "";
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/approvals${suffix}`);
      return res.raw;
    },
  },
  {
    name: "approve_action",
    description: "Approve and execute a pending AI action.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { action_id: { type: "string" } },
      required: ["action_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(
        `/api/v1/projects/${pid}/approvals/${args["action_id"]}/approve`,
      );
      return res.raw;
    },
  },
  {
    name: "reject_action",
    description: "Reject a pending AI action with an optional reason.",
    annotations: DESTRUCTIVE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        action_id: { type: "string" },
        reason: { type: "string" },
      },
      required: ["action_id"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body: Record<string, unknown> = {};
      if (args["reason"] !== undefined) body["reason"] = args["reason"];
      const res = await client.post<unknown>(
        `/api/v1/projects/${pid}/approvals/${args["action_id"]}/reject`,
        body,
      );
      return res.raw;
    },
  },
  {
    name: "get_analytics_overview",
    description: "Get project analytics overview metrics over the last N days.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        days: { type: "number", default: 30, description: "Lookback window in days (default: 30)" },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const days = args["days"] !== undefined && args["days"] !== null ? Number(args["days"]) : 30;
      const res = await client.get<unknown>(
        `/api/v1/projects/${pid}/analytics/overview?days=${encodeURIComponent(String(days))}`,
      );
      return res.raw;
    },
  },
  {
    name: "list_forms",
    description: "List public-facing intake forms for the current project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/forms`);
      return res.raw;
    },
  },
  {
    name: "list_beacons",
    description: "List floating help beacons for the current project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/beacons`);
      return res.raw;
    },
  },
  {
    name: "list_projects",
    description: "List projects in the current org.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const orgId = client.requireOrg();
      const res = await client.get<unknown>(`/api/v1/orgs/${orgId}/projects`);
      return res.raw;
    },
  },
  {
    name: "create_project",
    description: "Create a new project in the current org.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        domain: { type: "string" },
      },
      required: ["name"],
    },
    async call(client, args) {
      const orgId = client.requireOrg();
      const res = await client.post<unknown>(`/api/v1/orgs/${orgId}/projects`, args);
      return res.raw;
    },
  },
  {
    name: "get_widget_config",
    description: "Get the current chat widget configuration for the project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/widget/config`);
      return res.raw;
    },
  },
  {
    name: "update_widget_config",
    description: "Patch the widget configuration (theme, color, position, greeting, title, subtitle).",
    annotations: WRITE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        theme: { type: "string", enum: ["light", "dark", "auto"] },
        color: { type: "string", description: "Hex brand color, e.g. #F26B3A" },
        position: { type: "string", enum: ["bottom-right", "bottom-left"] },
        greeting: { type: "string", description: "Welcome greeting message" },
        welcome_message: { type: "string", description: "Alias for greeting" },
        title: { type: "string", description: "Widget header title" },
        subtitle: { type: "string", description: "Widget header subtitle" },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body: Record<string, unknown> = {};
      if (args["theme"] !== undefined) body["theme"] = args["theme"];
      const color = args["color"] ?? args["primary_color"];
      if (color !== undefined) body["color"] = color;
      if (args["position"] !== undefined) body["position"] = args["position"];
      const greeting = args["greeting"] ?? args["welcome_message"];
      if (greeting !== undefined) body["welcome_message"] = greeting;
      if (args["title"] !== undefined || args["subtitle"] !== undefined) {
        const existingLabels =
          args["labels_json"] && typeof args["labels_json"] === "object" && !Array.isArray(args["labels_json"])
            ? (args["labels_json"] as Record<string, unknown>)
            : {};
        const labels: Record<string, unknown> = { ...existingLabels };
        if (args["title"] !== undefined) labels["chatHeadingTitle"] = args["title"];
        if (args["subtitle"] !== undefined) labels["chatHeadingSublabel"] = args["subtitle"];
        body["labels_json"] = labels;
      } else if (args["labels_json"] !== undefined) {
        body["labels_json"] = args["labels_json"];
      }
      for (const passthrough of ["enabled", "show_branding", "show_kb_search", "locale", "mode"] as const) {
        if (args[passthrough] !== undefined) body[passthrough] = args[passthrough];
      }
      const res = await client.patch<unknown>(`/api/v1/projects/${pid}/widget/config`, body);
      return res.raw;
    },
  },
  {
    name: "list_integrations",
    description: "List integrations (Slack, Shopify, Stripe, Linear, GitHub, Discord, Medusa) connected to the project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/integrations`);
      return res.raw;
    },
  },
  {
    name: "browse_integration_catalog",
    description: "Browse all available integrations with install state. Optional category/status/query filters.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "Free-text search" },
        category: { type: "string" },
        status: { type: "string" },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      for (const k of ["q", "category", "status"] as const) {
        const v = args[k];
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/integrations/catalog?${qs}`);
      return res.raw;
    },
  },
  {
    name: "get_integration_install_url",
    description: "Return a browser URL the user should open to install or reconnect an integration.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { provider: { type: "string", description: "e.g. slack, github, shopify" } },
      required: ["provider"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(`/api/v1/projects/${pid}/integrations/${args["provider"]}/install-url`);
      return res.raw;
    },
  },
  {
    name: "disconnect_integration",
    description: "Disconnect an integration (status=disconnected, sidebar hidden).",
    annotations: DESTRUCTIVE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { provider: { type: "string" } },
      required: ["provider"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.del<unknown>(`/api/v1/projects/${pid}/integrations/${args["provider"]}`);
      return res.raw;
    },
  },
  {
    name: "list_webhooks",
    description: "List outbound webhooks for the project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/webhooks`);
      return res.raw;
    },
  },
  {
    name: "create_webhook",
    description: "Subscribe a URL to webhook events. Events can use wildcards like conversation.*",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string" },
        events: { type: "array", items: { type: "string" } },
      },
      required: ["url", "events"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(`/api/v1/projects/${pid}/webhooks`, args);
      return res.raw;
    },
  },
];

export function buildRemoteMcpConfig(opts: { projectId?: string } = {}): Record<string, unknown> {
  const headers: Record<string, string> = {
    Authorization: "Bearer YOUR_RIQ_API_KEY",
  };
  if (opts.projectId) {
    headers["X-Project-Id"] = opts.projectId;
  }

  return {
    endpoint: REMOTE_MCP_URL,
    transport: "streamable-http",
    protocolVersion: MCP_PROTOCOL_VERSION,
    claude_code: {
      cli: [
        `claude mcp add --transport http rogeriq ${REMOTE_MCP_URL}`,
        ...Object.entries(headers).map(([name, value]) => `--header "${name}: ${value}"`),
      ].join(" "),
      mcpServers: {
        rogeriq: {
          type: "http",
          url: REMOTE_MCP_URL,
          headers,
        },
      },
    },
    // Claude Desktop's config file only takes servers that run on the computer.
    claude_desktop: {
      steps: [
        "Open https://claude.ai/customize/connectors, or Customize > Connectors in the app.",
        `Press Add, then Add custom connector, and paste ${REMOTE_MCP_URL}.`,
        "Press Continue, Add and Connect, and sign in to RogerIQ. You need no API key.",
        "On a Team or Enterprise plan an owner adds it first, under Organization settings > Connectors.",
      ],
    },
    cursor: {
      mcpServers: {
        rogeriq: {
          url: REMOTE_MCP_URL,
          headers,
        },
      },
    },
    codex: {
      cli: `codex mcp add rogeriq --url ${REMOTE_MCP_URL}`,
      cli_with_key: `codex mcp add rogeriq --url ${REMOTE_MCP_URL} --bearer-token-env-var RIQ_API_KEY`,
    },
  };
}

export const mcp: CommandGroup = {
  summary: "Run local stdio MCP server or print hosted remote MCP client config",
  subcommands: {
    _default: {
      summary: "Start MCP stdio server (pass --remote to print hosted Streamable HTTP config)",
      usage: "rogeriq mcp [--remote]",
      flags: [{ name: "remote", type: "boolean" }],
      async run({ flags }) {
        if (flags["remote"] === true) {
          const config = buildRemoteMcpConfig({
            projectId: flags["project"] as string | undefined,
          });
          process.stdout.write(JSON.stringify(config, null, 2) + "\n");
          return;
        }
        await runMcpServer();
      },
    },
    config: {
      summary: "Print how to connect Claude Code, Claude Desktop, Cursor and Codex to the hosted MCP server",
      usage: "rogeriq mcp config [--project <id>]",
      run({ flags }) {
        const config = buildRemoteMcpConfig({
          projectId: flags["project"] as string | undefined,
        });
        process.stdout.write(JSON.stringify(config, null, 2) + "\n");
      },
    },
    "list-tools": {
      summary: "Print the list of MCP tools with schemas and annotations",
      run() {
        const list = mcpTools.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: t.annotations,
        }));
        process.stdout.write(JSON.stringify(list, null, 2) + "\n");
      },
    },
  },
};

// ─── MCP JSON-RPC server ───────────────────────────────────────────────

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
}

export function createMcpRequestHandler(client?: ApiClient) {
  return async (req: JsonRpcRequest): Promise<unknown> => {
    switch (req.method) {
      case "initialize":
        return {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "rogeriq", version: MCP_SERVER_VERSION },
        };
      case "notifications/initialized":
        return undefined;
      case "tools/list":
        return {
          tools: mcpTools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: t.annotations,
          })),
        };
      case "tools/call": {
        const name = (req.params?.["name"] as string) ?? "";
        const args = (req.params?.["arguments"] as Record<string, unknown>) ?? {};
        const tool = mcpTools.find((t) => t.name === name);
        if (!tool) {
          return {
            content: [{ type: "text", text: `Unknown tool: ${name}` }],
            isError: true,
          };
        }
        if (!client) {
          return {
            content: [{ type: "text", text: "No API key. Set RIQ_API_KEY env var or run `rogeriq auth login`." }],
            isError: true,
          };
        }
        try {
          const result = await tool.call(client, args);
          return {
            content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return {
            content: [{ type: "text", text: `Error: ${msg}` }],
            isError: true,
          };
        }
      }
      case "ping":
        return {};
      default:
        throw rpcError(-32601, `Method not found: ${req.method}`);
    }
  };
}

export async function processMcpLine(
  line: string,
  handle: (req: JsonRpcRequest) => Promise<unknown>,
  writeResponse: (msg: Record<string, unknown>) => void = respond,
): Promise<void> {
  let req: JsonRpcRequest;
  try {
    const parsed: unknown = JSON.parse(line);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      writeResponse({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid Request" },
      });
      return;
    }
    req = parsed as JsonRpcRequest;
  } catch {
    writeResponse({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
    return;
  }
  try {
    const result = await handle(req);
    if (req.id !== undefined && req.id !== null && result !== undefined) {
      writeResponse({ jsonrpc: "2.0", id: req.id, result });
    }
  } catch (e) {
    const err = e as { code?: number; message?: string };
    if (req.id !== undefined && req.id !== null) {
      writeResponse({
        jsonrpc: "2.0",
        id: req.id,
        error: { code: err.code ?? -32603, message: err.message ?? "Internal error" },
      });
    }
  }
}

async function runMcpServer(): Promise<void> {
  let client: ApiClient | undefined;
  try {
    client = new ApiClient();
  } catch (e) {
    // Surface init failure as protocol error after initialize so Claude shows it.
    logInfo(`MCP: ApiClient init failed: ${e instanceof Error ? e.message : String(e)}`);
  }

  process.stdin.setEncoding("utf8");
  let buffer = "";

  const handle = createMcpRequestHandler(client);

  process.stdin.on("data", (chunk: string) => {
    buffer += chunk;
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      void processMcpLine(line, handle);
    }
  });

  process.stdin.on("end", () => process.exit(0));

  // Keep alive
  await new Promise(() => {});
}

function respond(msg: Record<string, unknown>): void {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function rpcError(code: number, message: string): Error & { code: number } {
  const err = new Error(message) as Error & { code: number };
  err.code = code;
  return err;
}
