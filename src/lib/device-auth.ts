import { spawn } from "node:child_process";
import { hostname, userInfo } from "node:os";
import { CliError } from "./errors.js";

/**
 * Implements the OAuth-style device authorization flow. Designed to be
 * called from `rogeriq auth login` with sensible defaults but exposed as
 * a building block so other commands could reuse it.
 */

export interface DeviceFlowOptions {
  apiBase: string;
  /** Skip browser open. Useful for SSH / headless boxes. */
  noBrowser?: boolean;
  /** Override the client name surfaced on the authorization page. */
  clientName?: string;
  /** Override polling interval (seconds). Server may also dictate via "interval". */
  pollInterval?: number;
  /** Hard timeout (seconds). Default 600 = 10 min. */
  timeoutSeconds?: number;
  /** Called once with code + URL so the caller can render UI. */
  onPrompt?: (info: { userCode: string; verificationUri: string; verificationUriComplete: string }) => void;
  /** Called each poll attempt. */
  onPoll?: (attempt: number) => void;
}

export interface DeviceFlowResult {
  apiKey: string;
  orgId?: string;
  scopes?: string[];
}

interface DeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

interface TokenResponse {
  access_token?: string;
  api_key?: string;
  org_id?: string;
  scopes?: string[];
}

interface TokenPendingResponse {
  status?: "pending";
  code?: string;
  interval?: number;
}

interface ErrorResponse {
  error?: string;
  code?: string;
  interval?: number;
}

export async function runDeviceFlow(opts: DeviceFlowOptions): Promise<DeviceFlowResult> {
  const base = opts.apiBase.replace(/\/$/, "");
  const clientName = opts.clientName ?? defaultClientName();

  // 1) Get a device code.
  const codeRes = await fetch(`${base}/api/auth/device/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: clientName }),
  });
  if (!codeRes.ok) {
    throw new CliError(
      `Failed to start device flow: ${codeRes.status} ${codeRes.statusText}`,
      "DEVICE_CODE_FAILED",
      2,
    );
  }
  const codeBody = (await codeRes.json()) as DeviceCodeResponse;

  // 2) Surface the code + URL.
  opts.onPrompt?.({
    userCode: codeBody.user_code,
    verificationUri: codeBody.verification_uri,
    verificationUriComplete: codeBody.verification_uri_complete,
  });

  if (!opts.noBrowser) {
    openBrowser(codeBody.verification_uri_complete);
  }

  // 3) Poll.
  const intervalMs = Math.max(1, opts.pollInterval ?? codeBody.interval) * 1000;
  const deadline = Date.now() + (opts.timeoutSeconds ?? 600) * 1000;
  let interval = intervalMs;
  let attempt = 0;

  while (Date.now() < deadline) {
    attempt += 1;
    opts.onPoll?.(attempt);
    await sleep(interval);

    const res = await fetch(`${base}/api/auth/device/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_code: codeBody.device_code }),
    });

    if (res.status === 202) {
      // Still pending — keep polling.
      const pending = (await safeJson(res)) as TokenPendingResponse;
      if (pending?.interval) interval = Math.max(1, pending.interval) * 1000;
      continue;
    }

    if (res.status === 429) {
      const body = (await safeJson(res)) as ErrorResponse;
      if (body?.interval) interval = Math.max(1, body.interval) * 1000;
      else interval = Math.min(60_000, interval * 2);
      continue;
    }

    if (res.status === 410) {
      throw new CliError(
        "Device code expired. Run `rogeriq auth login` again.",
        "DEVICE_CODE_EXPIRED",
        3,
      );
    }

    if (res.status === 403) {
      throw new CliError(
        "Authorization denied.",
        "ACCESS_DENIED",
        3,
      );
    }

    if (!res.ok) {
      const body = (await safeJson(res)) as ErrorResponse;
      throw new CliError(
        body?.error ?? `Device flow failed: ${res.status} ${res.statusText}`,
        body?.code ?? `HTTP_${res.status}`,
        2,
      );
    }

    const token = (await res.json()) as TokenResponse;
    const apiKey = token.access_token ?? token.api_key;
    if (!apiKey) {
      throw new CliError("Server returned no API key", "MISSING_API_KEY", 2);
    }
    return { apiKey, orgId: token.org_id, scopes: token.scopes };
  }

  throw new CliError(
    "Timed out waiting for browser authorization (10 minutes).",
    "DEVICE_FLOW_TIMEOUT",
    3,
  );
}

function defaultClientName(): string {
  try {
    return `rogeriq-cli (${userInfo().username}@${hostname()})`.slice(0, 100);
  } catch {
    return "rogeriq-cli";
  }
}

function openBrowser(url: string): void {
  const platform = process.platform;
  const cmd = platform === "darwin" ? "open"
    : platform === "win32" ? "cmd"
    : "xdg-open";
  const args = platform === "win32" ? ["/c", "start", "", url] : [url];

  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => { /* fall through to manual */ });
    child.unref();
  } catch {
    // Caller already printed the URL — user can copy/paste.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function safeJson(res: Response): Promise<unknown> {
  try { return await res.json(); } catch { return null; }
}
