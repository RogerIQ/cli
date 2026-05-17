import { ApiClient } from "../lib/api-client.js";
import { logInfo } from "../lib/output.js";
import type { CommandGroup } from "./index.js";

/**
 * Minimal MCP server (stdio transport, JSON-RPC 2.0).
 *
 * Spec: https://modelcontextprotocol.io/docs/specification
 *
 * Tools call into the same ApiClient the rest of the CLI uses, so an LLM
 * driving via MCP gets identical behavior to a human typing commands.
 * Configure in Claude Desktop / Claude Code:
 *
 *   "mcpServers": {
 *     "rogeriq": {
 *       "command": "rogeriq",
 *       "args": ["mcp"],
 *       "env": { "RIQ_API_KEY": "riq_...", "RIQ_PROJECT_ID": "prj_..." }
 *     }
 *   }
 */

interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  call: (client: ApiClient, args: Record<string, unknown>) => Promise<unknown>;
}

const tools: Tool[] = [
  {
    name: "list_conversations",
    description: "List support conversations (tickets) for the current project. Filter by status, priority, channel, contact, or free-text query.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["open", "snoozed", "resolved", "closed"] },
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
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        status: { type: "string", enum: ["open", "snoozed", "resolved", "closed"] },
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
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        content: { type: "string", description: "Markdown body" },
        category_id: { type: "string" },
        status: { type: "string", enum: ["draft", "published"] },
      },
      required: ["title", "content"],
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post<unknown>(`/api/v1/projects/${pid}/kb/articles`, args);
      return res.raw;
    },
  },
  {
    name: "agent_respond",
    description: "Ask the AI agent to draft and send a response on a conversation.",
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
    name: "list_projects",
    description: "List projects in the current org.",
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
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get<unknown>(`/api/v1/projects/${pid}/widget/config`);
      return res.raw;
    },
  },
  {
    name: "update_widget_config",
    description: "Patch the widget configuration (theme, launcher, primary color, etc).",
    inputSchema: {
      type: "object",
      properties: {
        theme: { type: "string" },
        launcher_style: { type: "string" },
        primary_color: { type: "string" },
        position: { type: "string" },
        welcome_message: { type: "string" },
      },
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.patch<unknown>(`/api/v1/projects/${pid}/widget/config`, args);
      return res.raw;
    },
  },
  {
    name: "list_integrations",
    description: "List integrations (Slack, Shopify, Stripe, Linear, GitHub, Discord) connected to the project.",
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

export const mcp: CommandGroup = {
  summary: "Run an MCP server (stdio) so Claude / agents can call the API directly",
  subcommands: {
    _default: {
      summary: "Start MCP stdio server (use from Claude Desktop / Claude Code)",
      async run() {
        await runMcpServer();
      },
    },
    "list-tools": {
      summary: "Print the list of MCP tools (for inspection / docs)",
      run() {
        const list = tools.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        }));
        process.stdout.write(JSON.stringify(list, null, 2) + "\n");
      },
    },
  },
};

// ─── MCP JSON-RPC server ───────────────────────────────────────────────

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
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

  const handle = async (req: JsonRpcRequest): Promise<unknown> => {
    switch (req.method) {
      case "initialize":
        return {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "rogeriq", version: "0.3.0" },
        };
      case "notifications/initialized":
        return undefined;
      case "tools/list":
        return {
          tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        };
      case "tools/call": {
        const name = (req.params?.["name"] as string) ?? "";
        const args = (req.params?.["arguments"] as Record<string, unknown>) ?? {};
        const tool = tools.find((t) => t.name === name);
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

  process.stdin.on("data", (chunk: string) => {
    buffer += chunk;
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      void processLine(line, handle);
    }
  });

  process.stdin.on("end", () => process.exit(0));

  // Keep alive
  await new Promise(() => {});
}

async function processLine(line: string, handle: (req: JsonRpcRequest) => Promise<unknown>): Promise<void> {
  let req: JsonRpcRequest;
  try {
    req = JSON.parse(line) as JsonRpcRequest;
  } catch {
    return;
  }
  try {
    const result = await handle(req);
    if (req.id !== undefined && req.id !== null && result !== undefined) {
      respond({ jsonrpc: "2.0", id: req.id, result });
    }
  } catch (e) {
    const err = e as { code?: number; message?: string };
    if (req.id !== undefined && req.id !== null) {
      respond({
        jsonrpc: "2.0",
        id: req.id,
        error: { code: err.code ?? -32603, message: err.message ?? "Internal error" },
      });
    }
  }
}

function respond(msg: Record<string, unknown>): void {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function rpcError(code: number, message: string): Error & { code: number } {
  const err = new Error(message) as Error & { code: number };
  err.code = code;
  return err;
}
