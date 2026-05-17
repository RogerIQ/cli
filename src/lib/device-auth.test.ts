import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { runDeviceFlow } from "./device-auth.js";
import { CliError } from "./errors.js";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("runDeviceFlow", () => {
  it("happy path: code → pending → authorized", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          device_code: "dc_abc",
          user_code: "ABCD-1234",
          verification_uri: "https://example.com/device",
          verification_uri_complete: "https://example.com/device?code=ABCD-1234",
          expires_in: 900,
          interval: 1,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ status: "pending" }, 202))
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: "riq_returned_key",
          org_id: "org_x",
          scopes: ["read", "write"],
        }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const promise = runDeviceFlow({
      apiBase: "https://api.example.com",
      noBrowser: true,
      pollInterval: 1,
    });

    // Drain the polling delays.
    for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(2000);

    const result = await promise;
    expect(result.apiKey).toBe("riq_returned_key");
    expect(result.orgId).toBe("org_x");
    expect(result.scopes).toEqual(["read", "write"]);
    // 1 code request + at least 2 token polls.
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("propagates ACCESS_DENIED on 403", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          device_code: "dc_abc",
          user_code: "ABCD-1234",
          verification_uri: "https://example.com/device",
          verification_uri_complete: "https://example.com/device?code=ABCD-1234",
          expires_in: 900,
          interval: 1,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: "denied", code: "ACCESS_DENIED" }, 403));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const promise = runDeviceFlow({
      apiBase: "https://api.example.com",
      noBrowser: true,
      pollInterval: 1,
    });
    const expectation = expect(promise).rejects.toMatchObject({
      code: "ACCESS_DENIED",
      exitCode: 3,
    });
    for (let i = 0; i < 3; i++) await vi.advanceTimersByTimeAsync(2000);
    await expectation;
  });

  it("propagates DEVICE_CODE_EXPIRED on 410", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          device_code: "dc_abc",
          user_code: "ABCD-1234",
          verification_uri: "https://example.com/device",
          verification_uri_complete: "https://example.com/device?code=ABCD-1234",
          expires_in: 900,
          interval: 1,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: "expired", code: "EXPIRED_TOKEN" }, 410));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const promise = runDeviceFlow({
      apiBase: "https://api.example.com",
      noBrowser: true,
      pollInterval: 1,
    });
    // Attach rejection expectation BEFORE advancing timers so vitest doesn't
    // record the rejection as unhandled.
    const expectation = expect(promise).rejects.toBeInstanceOf(CliError);
    for (let i = 0; i < 3; i++) await vi.advanceTimersByTimeAsync(2000);
    await expectation;
  });

  it("backs off on 429 SLOW_DOWN", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          device_code: "dc_abc",
          user_code: "ABCD-1234",
          verification_uri: "https://example.com/device",
          verification_uri_complete: "https://example.com/device?code=ABCD-1234",
          expires_in: 900,
          interval: 1,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: "slow", code: "SLOW_DOWN", interval: 2 }, 429))
      .mockResolvedValueOnce(jsonResponse({ access_token: "riq_x", org_id: "org_y" }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const promise = runDeviceFlow({
      apiBase: "https://api.example.com",
      noBrowser: true,
      pollInterval: 1,
    });

    for (let i = 0; i < 8; i++) await vi.advanceTimersByTimeAsync(2000);

    const result = await promise;
    expect(result.apiKey).toBe("riq_x");
  });
});
