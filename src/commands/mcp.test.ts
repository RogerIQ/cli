import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ApiClient } from "../lib/api-client.js";
import {
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_VERSION,
  REMOTE_MCP_URL,
  buildRemoteMcpConfig,
  createMcpRequestHandler,
  mcp,
  mcpTools,
  processMcpLine,
} from "./mcp.js";

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  process.env["RIQ_API_KEY"] = "riq_test_key";
  process.env["RIQ_API_BASE"] = "https://api.example.com";
  process.env["RIQ_PROJECT_ID"] = "prj_test";
  process.env["RIQ_ORG_ID"] = "org_test";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env["RIQ_API_KEY"];
  delete process.env["RIQ_API_BASE"];
  delete process.env["RIQ_PROJECT_ID"];
  delete process.env["RIQ_ORG_ID"];
  vi.restoreAllMocks();
});

describe("MCP server v1.0", () => {
  it("returns protocolVersion 2025-06-18 and version 1.0.0 on initialize", async () => {
    const client = new ApiClient();
    const handle = createMcpRequestHandler(client);
    const replies: Record<string, unknown>[] = [];

    await processMcpLine(
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      handle,
      (m) => replies.push(m),
    );

    expect(replies).toEqual([
      {
        jsonrpc: "2.0",
        id: 1,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "rogeriq", version: MCP_SERVER_VERSION },
        },
      },
    ]);
  });

  it("emits a JSON-RPC 2.0 parse error (-32700) on malformed JSON stdin line", async () => {
    const handle = createMcpRequestHandler();
    const replies: Record<string, unknown>[] = [];

    await processMcpLine("{not valid json", handle, (m) => replies.push(m));

    expect(replies).toEqual([
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      },
    ]);
  });

  it("includes annotations on every tool and exposes all v1.0 tools", async () => {
    const handle = createMcpRequestHandler();
    const res = (await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as {
      tools: Array<{ name: string; annotations?: Record<string, unknown> }>;
    };

    expect(res.tools.length).toBe(mcpTools.length);
    for (const t of res.tools) {
      expect(t.annotations).toBeDefined();
      expect(typeof t.annotations?.["readOnlyHint"]).toBe("boolean");
      expect(typeof t.annotations?.["destructiveHint"]).toBe("boolean");
      expect(typeof t.annotations?.["idempotentHint"]).toBe("boolean");
    }

    const names = new Set(res.tools.map((t) => t.name));
    for (const required of [
      "list_drafts",
      "generate_draft",
      "approve_draft",
      "discard_draft",
      "list_project_memory",
      "add_project_memory",
      "get_customer_memory",
      "list_approvals",
      "approve_action",
      "reject_action",
      "get_analytics_overview",
      "list_forms",
      "list_beacons",
    ]) {
      expect(names.has(required)).toBe(true);
    }

    const updateConv = mcpTools.find((t) => t.name === "update_conversation");
    const statusProp = (updateConv?.inputSchema?.["properties"] as Record<string, { enum?: string[] }>)?.["status"];
    expect(statusProp?.enum).toEqual(["open", "pending", "snoozed", "resolved", "closed"]);
    expect(statusProp?.enum).not.toContain("spam");
  });

  it("update_widget_config sends color (mapping primary_color) and never launcher_style", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { color: "#ff00aa" } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const handle = createMcpRequestHandler(new ApiClient());
    await handle({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "update_widget_config",
        arguments: {
          primary_color: "#ff00aa",
          launcher_style: "circle",
          theme: "auto",
          greeting: "Hey!",
          title: "Chat",
        },
      },
    });

    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/v1/projects/prj_test/widget/config");
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({
      theme: "auto",
      color: "#ff00aa",
      welcome_message: "Hey!",
      labels_json: { chatHeadingTitle: "Chat" },
    });
    expect(body).not.toHaveProperty("primary_color");
    expect(body).not.toHaveProperty("launcher_style");
  });

  it("create_kb_article sends category instead of category_id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { id: "kb_1" } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const handle = createMcpRequestHandler(new ApiClient());
    await handle({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "create_kb_article",
        arguments: { title: "Shipping", content: "3-5 days", category_id: "shipping" },
      },
    });

    const body = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(body).toEqual({ title: "Shipping", content: "3-5 days", category: "shipping" });
    expect(body).not.toHaveProperty("category_id");
  });

  it("executes new v1.0 MCP tools against their v1 endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: [] }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const handle = createMcpRequestHandler(new ApiClient());
    const r1 = (await handle({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "list_drafts", arguments: { conversation_id: "con_1" } },
    })) as { isError?: boolean };
    const r2 = (await handle({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "approve_action", arguments: { action_id: "act_1" } },
    })) as { isError?: boolean };
    const r3 = (await handle({
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "get_analytics_overview", arguments: { days: 7 } },
    })) as { isError?: boolean };

    expect(r1.isError).toBeUndefined();
    expect(r2.isError).toBeUndefined();
    expect(r3.isError).toBeUndefined();
    expect(fetchMock.mock.calls.map((c) => [c[0], (c[1] as RequestInit).method])).toEqual([
      ["https://api.example.com/api/v1/projects/prj_test/conversations/con_1/drafts", "GET"],
      ["https://api.example.com/api/v1/projects/prj_test/approvals/act_1/approve", "POST"],
      ["https://api.example.com/api/v1/projects/prj_test/analytics/overview?days=7", "GET"],
    ]);
  });

  it("prints remote Streamable HTTP MCP configs for --remote and config subcommand", async () => {
    const cfg = buildRemoteMcpConfig({ projectId: "prj_123" });
    expect(cfg["endpoint"]).toBe(REMOTE_MCP_URL);
    const key = "Bearer YOUR_RIQ_API_KEY";
    const headers = { Authorization: key, "X-Project-Id": "prj_123" };
    expect(cfg["claude_code"]).toEqual({
      cli: `claude mcp add --transport http rogeriq ${REMOTE_MCP_URL} --header "Authorization: ${key}" --header "X-Project-Id: prj_123"`,
      mcpServers: { rogeriq: { type: "http", url: REMOTE_MCP_URL, headers } },
    });
    expect(cfg["cursor"]).toEqual({ mcpServers: { rogeriq: { url: REMOTE_MCP_URL, headers } } });
    expect(cfg["codex"]).toEqual({
      cli: `codex mcp add rogeriq --url ${REMOTE_MCP_URL}`,
      cli_with_key: `codex mcp add rogeriq --url ${REMOTE_MCP_URL} --bearer-token-env-var RIQ_API_KEY`,
    });
    // Its config file only takes servers that run on the computer itself, and a key has no place in it.
    const desktop = cfg["claude_desktop"] as { steps: string[] };
    expect(Object.keys(desktop)).toEqual(["steps"]);
    expect(desktop.steps.join(" ")).toContain(REMOTE_MCP_URL);
    expect(desktop.steps.join(" ")).toContain("Add custom connector");

    const chunks: string[] = [];
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((c: string | Uint8Array) => {
      chunks.push(typeof c === "string" ? c : Buffer.from(c).toString("utf8"));
      return true;
    });
    await mcp.subcommands["_default"]!.run({ positional: [], flags: { remote: true } });
    spy.mockRestore();

    const parsed = JSON.parse(chunks.join(""));
    expect(parsed.endpoint).toBe("https://api.rogeriq.com/mcp");
    expect(parsed).toEqual(buildRemoteMcpConfig());
    expect(parsed.claude_code.cli).not.toContain("X-Project-Id");
  });
});
