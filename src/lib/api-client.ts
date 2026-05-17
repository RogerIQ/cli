import { CliError } from "./errors.js";
import { loadConfig } from "./config.js";

export interface ApiClientOptions {
  apiBase?: string;
  apiKey?: string;
  /** Override per-request. Otherwise loaded from config / env. */
  projectId?: string;
}

export interface ApiResponse<T> {
  data?: T;
  raw: unknown;
  status: number;
  requestId?: string;
  rateLimit?: {
    limit: number;
    remaining: number;
    resetAt: number;
  };
}

export interface ApiErrorBody {
  error: string;
  code?: string;
  request_id?: string;
  issues?: Array<{ path: string; message: string }>;
  retry_after?: number;
}

export class ApiClient {
  private apiBase: string;
  private apiKey: string;
  readonly projectId?: string;
  readonly orgId?: string;

  constructor(opts: ApiClientOptions = {}) {
    const cfg = loadConfig();
    this.apiBase = (opts.apiBase ?? cfg.apiBase!).replace(/\/$/, "");
    this.apiKey = opts.apiKey ?? cfg.apiKey ?? "";
    this.projectId = opts.projectId ?? cfg.projectId;
    this.orgId = cfg.orgId;

    if (!this.apiKey) {
      throw new CliError(
        "No API key configured. Run `rogeriq auth login --api-key riq_xxx` or set RIQ_API_KEY.",
        "AUTH_REQUIRED",
        3,
      );
    }
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    init: RequestInit = {},
  ): Promise<ApiResponse<T>> {
    const url = path.startsWith("http") ? path : `${this.apiBase}${path}`;
    const headers: Record<string, string> = {
      "X-API-Key": this.apiKey,
      "User-Agent": `rogeriq-cli/0.3.0 node/${process.versions.node}`,
      "Accept": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        ...init,
      });
    } catch (e) {
      throw new CliError(
        `Network error contacting ${url}: ${e instanceof Error ? e.message : String(e)}`,
        "NETWORK_ERROR",
        2,
      );
    }

    const requestId = res.headers.get("X-Request-Id") ?? undefined;
    const limit = res.headers.get("X-RateLimit-Limit");
    const remaining = res.headers.get("X-RateLimit-Remaining");
    const resetAt = res.headers.get("X-RateLimit-Reset");
    const rateLimit = limit
      ? {
          limit: Number(limit),
          remaining: Number(remaining),
          resetAt: Number(resetAt),
        }
      : undefined;

    const text = await res.text();
    let parsed: unknown = undefined;
    if (text) {
      try { parsed = JSON.parse(text); } catch { parsed = text; }
    }

    if (!res.ok) {
      const err = parsed as ApiErrorBody;
      const code = err?.code ?? `HTTP_${res.status}`;
      const message = err?.error ?? `Request failed: ${res.status} ${res.statusText}`;
      const exitCode = res.status === 401 || res.status === 403 ? 3 : res.status === 429 ? 4 : 2;

      // Retry 429 once after server-suggested delay (LLM-friendly: don't make agents handle this).
      if (
        res.status === 429 &&
        typeof err?.retry_after === "number" &&
        err.retry_after >= 0 &&
        err.retry_after <= 30
      ) {
        await sleep(err.retry_after * 1000);
        return this.request<T>(method, path, body, init);
      }

      const ce = new CliError(message, code, exitCode);
      ce.requestId = requestId;
      ce.statusCode = res.status;
      ce.issues = err?.issues;
      throw ce;
    }

    const data = (parsed as { data?: T } | undefined)?.data;
    return { data, raw: parsed, status: res.status, requestId, rateLimit };
  }

  get<T>(path: string) { return this.request<T>("GET", path); }
  post<T>(path: string, body?: unknown) { return this.request<T>("POST", path, body); }
  patch<T>(path: string, body?: unknown) { return this.request<T>("PATCH", path, body); }
  put<T>(path: string, body?: unknown) { return this.request<T>("PUT", path, body); }
  del<T>(path: string) { return this.request<T>("DELETE", path); }

  requireProject(): string {
    if (!this.projectId) {
      throw new CliError(
        "No project selected. Run `rogeriq projects use <id>`, pass --project <id>, or set RIQ_PROJECT_ID.",
        "PROJECT_REQUIRED",
        1,
      );
    }
    return this.projectId;
  }

  requireOrg(): string {
    if (!this.orgId) {
      throw new CliError(
        "No org selected. Run `rogeriq orgs use <id>` or set RIQ_ORG_ID.",
        "ORG_REQUIRED",
        1,
      );
    }
    return this.orgId;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
