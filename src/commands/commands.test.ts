import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { commands } from "./index.js";
import { parseArgs } from "../lib/args.js";
import { setOutputOpts } from "../lib/output.js";

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function captureStdout(): { out: string[]; restore: () => void } {
  const out: string[] = [];
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    out.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
    return true;
  });
  return { out, restore: () => spy.mockRestore() };
}

beforeEach(() => {
  process.env["RIQ_API_KEY"] = "riq_test_key";
  process.env["RIQ_API_BASE"] = "https://api.example.com";
  process.env["RIQ_PROJECT_ID"] = "prj_test";
  process.env["RIQ_ORG_ID"] = "org_test";
  setOutputOpts({ json: true, quiet: false });
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env["RIQ_API_KEY"];
  delete process.env["RIQ_API_BASE"];
  delete process.env["RIQ_PROJECT_ID"];
  delete process.env["RIQ_ORG_ID"];
  vi.restoreAllMocks();
});

describe("status", () => {
  it("shows what worked and fails like any other call when a part didn't", async () => {
    globalThis.fetch = vi.fn(async (url: string) =>
      url.endsWith("/agent/status")
        ? jsonResponse({ error: "Insufficient scope", code: "INSUFFICIENT_SCOPE" }, 403)
        : jsonResponse({ data: { open: 2 } }),
    ) as unknown as typeof fetch;

    const stdout = captureStdout();
    const run = commands["status"]!.subcommands["_default"]!.run({ positional: [], flags: {} });
    await expect(run).rejects.toMatchObject({ code: "INSUFFICIENT_SCOPE", exitCode: 3 });
    stdout.restore();

    expect(JSON.parse(stdout.out.join(""))).toEqual({
      project_id: "prj_test",
      conversations: { open: 2 },
      agent: { error: "Insufficient scope" },
      analytics: { open: 2 },
    });
  });
});

describe("CLI fixed commands", () => {
  it("agent models calls /api/v1/models and falls back to /api/projects/models on 404", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "Not found", code: "NOT_FOUND" }, 404))
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: "openai/gpt-4o", name: "GPT-4o" }] }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const stdout = captureStdout();
    await commands["agent"]!.subcommands["models"]!.run({ positional: [], flags: {} });
    stdout.restore();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]![0]).toBe("https://api.example.com/api/v1/models");
    expect(fetchMock.mock.calls[1]![0]).toBe("https://api.example.com/api/projects/models");
    expect(JSON.parse(stdout.out.join(""))).toEqual([{ id: "openai/gpt-4o", name: "GPT-4o" }]);
  });

  it("agent config nests --tone and --persona under settings and accepts --mode off", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: { ok: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const cmd = commands["agent"]!.subcommands["config"]!;
    const parsed = parseArgs(
      ["--mode", "off", "--tone", "concise", "--persona", "Billing specialist"],
      cmd.flags,
    );

    const stdout = captureStdout();
    await cmd.run(parsed);
    stdout.restore();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/v1/projects/prj_test/agent/config");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({
      agent_mode: "off",
      settings: { tone: "concise", persona: "Billing specialist" },
    });
  });

  it("agent knowledge-map hits /api/v1/projects/:pid/agent/knowledge-map", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { topics: 5 } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const stdout = captureStdout();
    await commands["agent"]!.subcommands["knowledge-map"]!.run({ positional: [], flags: {} });
    stdout.restore();

    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://api.example.com/api/v1/projects/prj_test/agent/knowledge-map",
    );
  });

  it("widget set maps --primary-color and --color to color, supports title/subtitle/greeting, and never sends launcher_style or primary_color", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { color: "#112233" } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const cmd = commands["widget"]!.subcommands["set"]!;
    const parsed = parseArgs(
      [
        "--primary-color",
        "#112233",
        "--theme",
        "dark",
        "--position",
        "bottom-left",
        "--title",
        "Help Desk",
        "--subtitle",
        "Usually replies in minutes",
        "--greeting",
        "Hello there!",
      ],
      cmd.flags,
    );

    const stdout = captureStdout();
    await cmd.run(parsed);
    stdout.restore();

    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/v1/projects/prj_test/widget/config");
    expect(init.method).toBe("PATCH");
    const sent = JSON.parse(init.body as string);
    expect(sent).toEqual({
      theme: "dark",
      color: "#112233",
      position: "bottom-left",
      welcome_message: "Hello there!",
      labels_json: {
        chatHeadingTitle: "Help Desk",
        chatHeadingSublabel: "Usually replies in minutes",
      },
    });
    expect(sent).not.toHaveProperty("primary_color");
    expect(sent).not.toHaveProperty("launcher_style");
  });

  it("forms create and update send fields (accepting both --fields and --schema alias)", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: { id: "frm_1" } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const createCmd = commands["forms"]!.subcommands["create"]!;
    const updateCmd = commands["forms"]!.subcommands["update"]!;

    const stdout = captureStdout();
    await createCmd.run(
      parseArgs(["--name", "Support", "--fields", '[{"type":"email","label":"Email"}]'], createCmd.flags),
    );
    await updateCmd.run(
      parseArgs(["frm_1", "--schema", '[{"type":"text","label":"Order ID"}]'], updateCmd.flags),
    );
    stdout.restore();

    const createBody = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(createBody).toEqual({
      name: "Support",
      fields: [{ type: "email", label: "Email" }],
    });
    expect(createBody).not.toHaveProperty("schema");

    const updateBody = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string);
    expect(updateBody).toEqual({
      fields: [{ type: "text", label: "Order ID" }],
    });
    expect(updateBody).not.toHaveProperty("schema");
  });

  it("kb create sends category (never category_id) and kb ingest-url posts to /api/v1/.../kb/ingest-url", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: { id: "kb_1" } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const createCmd = commands["kb"]!.subcommands["create"]!;
    const ingestUrlCmd = commands["kb"]!.subcommands["ingest-url"]!;

    const stdout = captureStdout();
    await createCmd.run(
      parseArgs(
        ["--title", "Returns", "--content", "30 days", "--category-id", "billing", "--status", "published"],
        createCmd.flags,
      ),
    );
    await ingestUrlCmd.run(
      parseArgs(
        ["https://docs.example.com/returns", "--category", "billing", "--status", "draft"],
        ingestUrlCmd.flags,
      ),
    );
    stdout.restore();

    const createBody = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(createBody).toEqual({
      title: "Returns",
      content: "30 days",
      category: "billing",
      status: "published",
    });
    expect(createBody).not.toHaveProperty("category_id");

    const [ingestUrl, ingestInit] = fetchMock.mock.calls[1]! as [string, RequestInit];
    expect(ingestUrl).toBe("https://api.example.com/api/v1/projects/prj_test/kb/ingest-url");
    expect(JSON.parse(ingestInit.body as string)).toEqual({
      url: "https://docs.example.com/returns",
      category: "billing",
      status: "draft",
    });
  });
});

describe("CLI v1.0 new command groups", () => {
  it("drafts list/generate/approve/discard hit the right v1 endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: { ok: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const stdout = captureStdout();
    await commands["drafts"]!.subcommands["list"]!.run({ positional: ["con_1"], flags: {} });
    await commands["drafts"]!.subcommands["generate"]!.run({ positional: ["con_1"], flags: {} });
    await commands["drafts"]!.subcommands["approve"]!.run({ positional: ["con_1", "drf_1"], flags: {} });
    await commands["drafts"]!.subcommands["discard"]!.run({ positional: ["con_1", "drf_1"], flags: {} });
    stdout.restore();

    expect(fetchMock.mock.calls.map((c) => [c[0], (c[1] as RequestInit).method])).toEqual([
      ["https://api.example.com/api/v1/projects/prj_test/conversations/con_1/drafts", "GET"],
      ["https://api.example.com/api/v1/projects/prj_test/conversations/con_1/drafts/generate", "POST"],
      ["https://api.example.com/api/v1/projects/prj_test/conversations/con_1/drafts/drf_1/approve", "POST"],
      ["https://api.example.com/api/v1/projects/prj_test/conversations/con_1/drafts/drf_1/discard", "POST"],
    ]);
  });

  it("memory list/add/delete/customer/add-note hit the right v1 endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: { ok: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const stdout = captureStdout();
    await commands["memory"]!.subcommands["list"]!.run({ positional: [], flags: { status: "active" } });
    await commands["memory"]!.subcommands["add"]!.run({
      positional: [],
      flags: { title: "SLA", content: "24h response", category: "policy" },
    });
    await commands["memory"]!.subcommands["delete"]!.run({ positional: ["mem_1"], flags: {} });
    await commands["memory"]!.subcommands["customer"]!.run({ positional: ["cnt_1"], flags: {} });
    await commands["memory"]!.subcommands["add-note"]!.run({
      positional: ["cnt_1"],
      flags: { note: "VIP customer" },
    });
    stdout.restore();

    expect(fetchMock.mock.calls.map((c) => [c[0], (c[1] as RequestInit).method])).toEqual([
      ["https://api.example.com/api/v1/projects/prj_test/memory?status=active", "GET"],
      ["https://api.example.com/api/v1/projects/prj_test/memory", "POST"],
      ["https://api.example.com/api/v1/projects/prj_test/memory/mem_1", "DELETE"],
      ["https://api.example.com/api/v1/projects/prj_test/contacts/cnt_1/memory", "GET"],
      ["https://api.example.com/api/v1/projects/prj_test/contacts/cnt_1/memory/notes", "POST"],
    ]);
    expect(JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string)).toEqual({
      title: "SLA",
      content: "24h response",
      category: "policy",
    });
    expect(JSON.parse((fetchMock.mock.calls[4]![1] as RequestInit).body as string)).toEqual({
      note: "VIP customer",
    });
  });

  it("approvals list/approve/reject hit the right v1 endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: { ok: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const stdout = captureStdout();
    await commands["approvals"]!.subcommands["list"]!.run({ positional: [], flags: { status: "pending" } });
    await commands["approvals"]!.subcommands["approve"]!.run({ positional: ["act_1"], flags: {} });
    await commands["approvals"]!.subcommands["reject"]!.run({
      positional: ["act_2"],
      flags: { reason: "Outside policy" },
    });
    stdout.restore();

    expect(fetchMock.mock.calls.map((c) => [c[0], (c[1] as RequestInit).method])).toEqual([
      ["https://api.example.com/api/v1/projects/prj_test/approvals?status=pending", "GET"],
      ["https://api.example.com/api/v1/projects/prj_test/approvals/act_1/approve", "POST"],
      ["https://api.example.com/api/v1/projects/prj_test/approvals/act_2/reject", "POST"],
    ]);
    expect(JSON.parse((fetchMock.mock.calls[2]![1] as RequestInit).body as string)).toEqual({
      reason: "Outside policy",
    });
  });

  it("analytics overview uses /api/v1/.../analytics/overview?days=...", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { total_conversations: 42 } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const stdout = captureStdout();
    await commands["analytics"]!.subcommands["overview"]!.run({ positional: [], flags: { days: "14" } });
    stdout.restore();

    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://api.example.com/api/v1/projects/prj_test/analytics/overview?days=14",
    );
  });

  it("integrations connect posts flat top-level fields with provider-specific convenience flags to /api/v1/.../connect", async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      jsonResponse({ data: { id: "int_1", status: "active" } }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const cmd = commands["integrations"]!.subcommands["connect"]!;
    const stdout = captureStdout();
    await cmd.run(
      parseArgs(
        ["medusa", "--url", "https://store.example.com", "--api-key", "sk_medusa", "--publishable-key", "pk_123"],
        cmd.flags,
      ),
    );
    await cmd.run(
      parseArgs(["github", "--token", "ghp_token_123"], cmd.flags),
    );
    await cmd.run(
      parseArgs(["github", "--api-key", "ghp_apikey_456"], cmd.flags),
    );
    await cmd.run(
      parseArgs(
        ["jira", "--url", "acme.atlassian.net", "--email", "ops@acme.com", "--api-key", "jira_tok_789"],
        cmd.flags,
      ),
    );
    await cmd.run(
      parseArgs(["stripe", "--secret-key", "sk_live_123"], cmd.flags),
    );
    await cmd.run(
      parseArgs(["shopify", "--url", "shop.myshopify.com", "--api-key", "shpat_123"], cmd.flags),
    );
    await cmd.run(
      parseArgs(["linear", "--api-key", "lin_api_123"], cmd.flags),
    );
    await cmd.run(
      parseArgs(["blockchain", "--config", '{"chains":["ethereum","base"]}'], cmd.flags),
    );
    stdout.restore();

    const [medusaUrl, medusaInit] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(medusaUrl).toBe("https://api.example.com/api/v1/projects/prj_test/integrations/medusa/connect");
    expect(medusaInit.method).toBe("POST");
    const medusaBody = JSON.parse(medusaInit.body as string);
    expect(medusaBody).toEqual({
      url: "https://store.example.com",
      base_url: "https://store.example.com",
      api_key: "sk_medusa",
      api_token: "sk_medusa",
      publishable_key: "pk_123",
    });
    expect(medusaBody).not.toHaveProperty("config");

    const [ghTokenUrl, ghTokenInit] = fetchMock.mock.calls[1]! as [string, RequestInit];
    expect(ghTokenUrl).toBe("https://api.example.com/api/v1/projects/prj_test/integrations/github/connect");
    expect(JSON.parse(ghTokenInit.body as string)).toEqual({
      access_token: "ghp_token_123",
    });

    const [ghKeyUrl, ghKeyInit] = fetchMock.mock.calls[2]! as [string, RequestInit];
    expect(ghKeyUrl).toBe("https://api.example.com/api/v1/projects/prj_test/integrations/github/connect");
    expect(JSON.parse(ghKeyInit.body as string)).toEqual({
      api_key: "ghp_apikey_456",
      access_token: "ghp_apikey_456",
    });

    const [jiraUrl, jiraInit] = fetchMock.mock.calls[3]! as [string, RequestInit];
    expect(jiraUrl).toBe("https://api.example.com/api/v1/projects/prj_test/integrations/jira/connect");
    expect(JSON.parse(jiraInit.body as string)).toEqual({
      url: "acme.atlassian.net",
      domain: "acme.atlassian.net",
      email: "ops@acme.com",
      api_key: "jira_tok_789",
      api_token: "jira_tok_789",
    });

    const stripeBody = JSON.parse((fetchMock.mock.calls[4]![1] as RequestInit).body as string);
    expect(stripeBody).toEqual({ secret_key: "sk_live_123", secretKey: "sk_live_123" });

    const shopifyBody = JSON.parse((fetchMock.mock.calls[5]![1] as RequestInit).body as string);
    expect(shopifyBody).toEqual({
      url: "shop.myshopify.com",
      shop: "shop.myshopify.com",
      api_key: "shpat_123",
      access_token: "shpat_123",
    });

    const linearBody = JSON.parse((fetchMock.mock.calls[6]![1] as RequestInit).body as string);
    expect(linearBody).toEqual({ api_key: "lin_api_123", apiKey: "lin_api_123" });

    const blockchainBody = JSON.parse((fetchMock.mock.calls[7]![1] as RequestInit).body as string);
    expect(blockchainBody).toEqual({ chains: ["ethereum", "base"] });
  });
});

describe("flags of every command", () => {
  const all = Object.entries(commands).flatMap(([group, { subcommands }]) =>
    Object.entries(subcommands).map(([name, command]) => [`${group} ${name}`, command] as const),
  );

  it.each(all)("%s knows the flags it reads and shows", (_, command) => {
    const known = new Set(["json", "quiet", "help", "version", "project", ...(command.flags ?? []).map((flag) => flag.name)]);
    const read = [...command.run.toString().matchAll(/flags,\s*"([a-z-]+)"|flags\["([a-z-]+)"\]/g)].map((m) => m[1] ?? m[2]!);
    const shown = [command.usage ?? "", ...(command.examples ?? [])].flatMap((text) =>
      [...text.matchAll(/(?<=\s|\[)--([a-z][a-z-]*)/g)].map((m) => m[1]!),
    );
    expect([...read, ...shown].filter((flag) => !known.has(flag))).toEqual([]);
  });

  it("conversations list sends the folder and the order", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ data: [{ id: "con_1" }] }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const cmd = commands["conversations"]!.subcommands["list"]!;
    const list = async (...argv: string[]) => {
      const stdout = captureStdout();
      try {
        await cmd.run(parseArgs(argv, cmd.flags));
      } finally {
        stdout.restore();
      }
    };

    await list("--folder", "waiting", "--sort", "waited");
    await list("--sort", "created_at", "--order", "asc");
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "https://api.example.com/api/v1/projects/prj_test/conversations?folder=waiting&sort=waited",
      "https://api.example.com/api/v1/projects/prj_test/conversations?sort=created_at&order=asc",
    ]);

    // The API skips a name it doesn't know, and a script would go through every conversation.
    await expect(list("--folder", "wating")).rejects.toThrow('Unknown --folder "wating". Use one of: waiting, mine,');
    await expect(list("--sort", "oldest")).rejects.toThrow('Unknown --sort "oldest". Use one of: created_at,');
    await expect(list("--order", "up")).rejects.toThrow('Unknown --order "up". Use one of: asc, desc');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("kb search shows the columns the API sends, and with --quiet the ids", async () => {
    const hit = { sourceType: "kb_article", sourceId: "kba_1", title: "Refunds", text: "Refunds take 3 days.", score: 0.82, chunkIndex: 0 };
    globalThis.fetch = vi.fn().mockImplementation(async () => jsonResponse({ data: [hit] })) as unknown as typeof fetch;
    const search = async () => {
      const stdout = captureStdout();
      await commands["kb"]!.subcommands["search"]!.run({ positional: ["refund"], flags: {} });
      stdout.restore();
      return stdout.out.join("");
    };

    const isTTY = process.stdout.isTTY;
    process.stdout.isTTY = true;
    setOutputOpts({ json: false, quiet: false });
    const [header, , row] = (await search()).split("\n");
    process.stdout.isTTY = isTTY;
    expect(header!.split(/\s+/).filter(Boolean)).toEqual(["sourceType", "sourceId", "title", "text", "score", "chunkIndex"]);
    expect(row).toContain("kba_1");
    expect(row).toContain("Refunds take 3 days.");

    setOutputOpts({ json: false, quiet: true });
    expect(await search()).toBe("kba_1\n");
  });
});
