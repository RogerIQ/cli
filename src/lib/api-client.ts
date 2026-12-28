import { CliError } from "./errors.js";
import { loadConfig } from "./config.js";

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RETRY_AFTER_SECONDS = 30;
const TRANSIENT_5XX_STATUSES = new Set([500, 502, 503, 504]);

export interface ApiClientOptions {
  apiBase?: string;
  apiKey?: string;
  /** Override per-request. Otherwise loaded from config / env. */
  projectId?: string;
  /** Maximum retries on 429 / transient 5xx / network errors (default: 2). A POST is only repeated after a 429 or without a connection. */
  maxRetries?: number;
  /** Per-attempt request timeout in milliseconds (default: 30000). */
  timeoutMs?: number;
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
  private maxRetries: number;
  private timeoutMs: number;
  readonly projectId?: string;
  readonly orgId?: string;

  constructor(opts: ApiClientOptions = {}) {
    const cfg = loadConfig();
    this.apiBase = (opts.apiBase ?? cfg.apiBase!).replace(/\/$/, "");
    this.apiKey = opts.apiKey ?? cfg.apiKey ?? "";
    this.maxRetries = Math.max(0, opts.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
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
      "User-Agent": `rogeriq-cli/1.0.0 node/${process.versions.node}`,
      "Accept": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const serializedBody = body === undefined ? undefined : JSON.stringify(body);
    const callerSignal = init.signal ?? undefined;

    // A POST sends or makes something. Once it may have arrived, a second one can be a second reply to a customer.
    const mayRepeat = method.toUpperCase() !== "POST";

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const signal = buildRequestSignal(this.timeoutMs, callerSignal);

      let res: Response;
      try {
        res = await fetch(url, {
          ...init,
          method,
          headers,
          body: serializedBody,
          signal,
        });
      } catch (e) {
        if (!callerSignal?.aborted && attempt < this.maxRetries && (mayRepeat || neverConnected(e))) {
          await sleep(computeJitteredBackoffMs(attempt));
          continue;
        }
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
        const err = (parsed && typeof parsed === "object" ? parsed : {}) as ApiErrorBody;
        const code = err?.code ?? `HTTP_${res.status}`;
        const message = err?.error ?? `Request failed: ${res.status} ${res.statusText}`;
        const exitCode = res.status === 401 || res.status === 403 ? 3 : res.status === 429 ? 4 : 2;
        const retryAfter = resolveRetryAfterSeconds(err?.retry_after, res.headers.get("Retry-After"));
        const canRetry = attempt < this.maxRetries && !callerSignal?.aborted;

        if (canRetry && res.status === 429) {
          if (retryAfter !== undefined && retryAfter > MAX_RETRY_AFTER_SECONDS) {
            const ce = new CliError(message, code, exitCode);
            ce.requestId = requestId;
            ce.statusCode = res.status;
            ce.issues = err?.issues;
            throw ce;
          }
          const delayMs =
            retryAfter !== undefined
              ? retryAfter === 0
                ? 0
                : retryAfter * 1000 + Math.floor(Math.random() * 100)
              : computeJitteredBackoffMs(attempt);
          await sleep(delayMs);
          continue;
        }

        if (canRetry && mayRepeat && TRANSIENT_5XX_STATUSES.has(res.status)) {
          const delayMs =
            retryAfter !== undefined && retryAfter <= MAX_RETRY_AFTER_SECONDS
              ? retryAfter === 0
                ? 0
                : retryAfter * 1000 + Math.floor(Math.random() * 100)
              : computeJitteredBackoffMs(attempt);
          await sleep(delayMs);
          continue;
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

    throw new CliError(`Request failed after ${this.maxRetries + 1} attempts`, "RETRY_EXHAUSTED", 2);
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

function buildRequestSignal(
  timeoutMs: number,
  callerSignal?: AbortSignal,
): AbortSignal | undefined {
  const timeoutSignal =
    timeoutMs > 0 && typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  if (callerSignal && timeoutSignal) {
    if (typeof AbortSignal.any === "function") {
      return AbortSignal.any([callerSignal, timeoutSignal]);
    }
    return callerSignal;
  }
  return callerSignal ?? timeoutSignal;
}

function resolveRetryAfterSeconds(
  bodyRetryAfter: unknown,
  headerValue: string | null,
): number | undefined {
  if (typeof bodyRetryAfter === "number" && Number.isFinite(bodyRetryAfter) && bodyRetryAfter >= 0) {
    return bodyRetryAfter;
  }
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const secs = Number(trimmed);
    return Number.isFinite(secs) && secs >= 0 ? secs : undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
}

/** Nothing reached the server: the name wasn't found, or it took no connection. Node says so, a browser doesn't. */
function neverConnected(error: unknown): boolean {
  type Cause = { code?: string; syscall?: string; errors?: Cause[] };
  const cause = (error as { cause?: Cause } | undefined)?.cause;
  // One per address the name stands for.
  const tries = cause?.errors ?? (cause ? [cause] : []);
  return (
    tries.length > 0 &&
    tries.every((t) => t.syscall === "connect" || t.syscall === "getaddrinfo" || t.code === "UND_ERR_CONNECT_TIMEOUT")
  );
}

function computeJitteredBackoffMs(attempt: number): number {
  const baseMs = 200 * Math.pow(2, attempt);
  const jitterMs = Math.floor(Math.random() * 150);
  return baseMs + jitterMs;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((r) => setTimeout(r, ms));
}
