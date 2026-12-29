import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { ApiClient } from "./api-client.js";
import { CliError } from "./errors.js";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env["RIQ_API_KEY"] = "riq_test_key";
  process.env["RIQ_API_BASE"] = "https://api.example.com";
  delete process.env["RIQ_PROJECT_ID"];
  delete process.env["RIQ_ORG_ID"];
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env["RIQ_API_KEY"];
  delete process.env["RIQ_API_BASE"];
});

function jsonResponse(body: unknown, init: Partial<{ status: number; headers: Record<string, string> }> = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

describe("ApiClient", () => {
  it("sends X-API-Key header on every request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { ok: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const client = new ApiClient();
    await client.get("/api/health");

    const call = fetchMock.mock.calls[0]!;
    const init = call[1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-API-Key"]).toBe("riq_test_key");
  });

  it("returns unwrapped data on success", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ data: { id: "con_1", subject: "Hi" } }),
    ) as unknown as typeof fetch;

    const client = new ApiClient();
    const res = await client.get<{ id: string; subject: string }>("/api/v1/projects/prj_x/conversations/con_1");
    expect(res.data).toEqual({ id: "con_1", subject: "Hi" });
    expect(res.status).toBe(200);
  });

  it("captures rate limit + request id headers", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(
        { data: {} },
        {
          headers: {
            "X-Request-Id": "req_abc",
            "X-RateLimit-Limit": "600",
            "X-RateLimit-Remaining": "599",
            "X-RateLimit-Reset": "1700000000",
          },
        },
      ),
    ) as unknown as typeof fetch;

    const client = new ApiClient();
    const res = await client.get("/api/v1/anything");
    expect(res.requestId).toBe("req_abc");
    expect(res.rateLimit).toEqual({ limit: 600, remaining: 599, resetAt: 1700000000 });
  });

  it("throws CliError with code + request id on 404", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(
        { error: "Conversation not found", code: "CONVERSATION_NOT_FOUND" },
        { status: 404, headers: { "X-Request-Id": "req_404" } },
      ),
    ) as unknown as typeof fetch;

    const client = new ApiClient();
    await expect(client.get("/api/v1/projects/prj/conversations/missing")).rejects.toMatchObject({
      code: "CONVERSATION_NOT_FOUND",
      statusCode: 404,
      requestId: "req_404",
      exitCode: 2,
    });
  });

  it("auto-retries on 429 with short retry_after", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ error: "rate limited", code: "RATE_LIMITED", retry_after: 0 }, { status: 429 }),
      )
      .mockResolvedValueOnce(jsonResponse({ data: { ok: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const client = new ApiClient();
    const res = await client.get<{ ok: boolean }>("/api/x");
    expect(res.data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("requireProject throws CliError when no project configured", () => {
    const client = new ApiClient();
    expect(() => client.requireProject()).toThrowError(CliError);
  });

  it("uses projectId override from constructor", () => {
    const client = new ApiClient({ projectId: "prj_override" });
    expect(client.requireProject()).toBe("prj_override");
  });

  it("throws when no api key configured", () => {
    delete process.env["RIQ_API_KEY"];
    expect(() => new ApiClient()).toThrowError(CliError);
  });

  it("bounds persistent 429 retries to maxRetries (never loops infinitely)", async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      jsonResponse({ error: "rate limited", code: "RATE_LIMITED", retry_after: 0 }, { status: 429 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const client = new ApiClient();
    await expect(client.get("/api/x")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      exitCode: 4,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("honors Retry-After HTTP header when body omits retry_after", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: "rate limited", code: "RATE_LIMITED" },
          { status: 429, headers: { "Retry-After": "0" } },
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ data: { ok: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const client = new ApiClient();
    const res = await client.get<{ ok: boolean }>("/api/x");
    expect(res.data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries transient 5xx and network errors boundedly and attaches timeout AbortSignal", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("connection reset"))
      .mockResolvedValueOnce(jsonResponse({ error: "unavailable" }, { status: 503 }))
      .mockResolvedValueOnce(jsonResponse({ data: { recovered: true } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const client = new ApiClient({ maxRetries: 2, timeoutMs: 15_000 });
    const res = await client.get<{ recovered: boolean }>("/api/x");
    expect(res.data).toEqual({ recovered: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("sends a reply again only when the first one can't have arrived", async () => {
    const failed = (cause: object) => Object.assign(new TypeError("fetch failed"), { cause });
    const calls = async (first: Response | Error) => {
      const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: { id: "msg_1" } }));
      if (first instanceof Error) fetchMock.mockRejectedValueOnce(first);
      else fetchMock.mockResolvedValueOnce(first);
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      await new ApiClient().post("/api/x", { content: "On its way." }).catch(() => undefined);
      return fetchMock.mock.calls.length;
    };
    expect(await calls(jsonResponse({ error: "bad gateway" }, { status: 502 }))).toBe(1);
    expect(await calls(jsonResponse({ error: "Blocked", code: "refused" }, { status: 422 }))).toBe(1);
    expect(await calls(failed({ code: "UND_ERR_SOCKET" }))).toBe(1);
    expect(await calls(failed({ code: "ECONNREFUSED", syscall: "connect" }))).toBe(2);
    expect(await calls(jsonResponse({ error: "rl", retry_after: 0 }, { status: 429 }))).toBe(2);
  });
});
