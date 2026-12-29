#!/usr/bin/env node

// src/lib/errors.ts
var CliError = class extends Error {
  code;
  exitCode;
  requestId;
  statusCode;
  issues;
  constructor(message, code = "CLI_ERROR", exitCode = 1) {
    super(message);
    this.code = code;
    this.exitCode = exitCode;
  }
};

// src/lib/args.ts
function parseArgs(argv, specs = []) {
  const byLong = new Map(specs.map((s) => [s.name, s]));
  const byShort = new Map(specs.filter((s) => s.alias).map((s) => [s.alias, s]));
  const positional = [];
  const flags = {};
  let i = 0;
  while (i < argv.length) {
    const tok = argv[i];
    if (tok === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      const name = eq >= 0 ? tok.slice(2, eq) : tok.slice(2);
      const inline = eq >= 0 ? tok.slice(eq + 1) : void 0;
      const spec = byLong.get(name);
      if (!spec) throw unknownFlag(`--${name}`, specs);
      i = applyFlag(flags, name, spec, inline, argv, i);
      continue;
    }
    if (tok.startsWith("-") && tok.length > 1) {
      const name = tok.slice(1);
      const spec = byShort.get(name);
      if (!spec) throw unknownFlag(tok, specs);
      i = applyFlag(flags, spec.name, spec, void 0, argv, i);
      continue;
    }
    positional.push(tok);
    i += 1;
  }
  return { positional, flags };
}
function unknownFlag(given, specs) {
  const close = specs.map((s) => ({ name: `--${s.name}`, away: distance(given, `--${s.name}`) })).sort((a, b) => a.away - b.away)[0];
  const hint = close && close.away <= 2 ? ` Did you mean ${close.name}?` : " See --help. If this is text and not a flag, put -- before it.";
  return new CliError(`Unknown flag ${given}.${hint}`, "UNKNOWN_FLAG");
}
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}
function applyFlag(flags, name, spec, inline, argv, i) {
  const type = spec.type ?? "boolean";
  if (type === "boolean") {
    flags[name] = inline === void 0 ? true : inline !== "false";
    return i + 1;
  }
  let value;
  if (inline !== void 0) {
    value = inline;
    i += 1;
  } else {
    const next = argv[i + 1];
    if (next === void 0 || next.startsWith("-")) {
      throw new CliError(
        `Flag --${name} requires a value. If the value starts with -, write --${name}="${next ?? "-value"}"`,
        "FLAG_NEEDS_VALUE"
      );
    }
    value = next;
    i += 2;
  }
  if (type === "array") {
    const existing = flags[name];
    if (Array.isArray(existing)) existing.push(value);
    else flags[name] = [value];
  } else {
    flags[name] = value;
  }
  return i;
}
function flagString(flags, name, fallback) {
  const v = flags[name];
  if (typeof v === "string") return v;
  return fallback;
}
function flagBool(flags, name) {
  return flags[name] === true;
}

// src/lib/output.ts
var globalOpts = {};
function setOutputOpts(opts) {
  globalOpts = { ...opts };
}
function shouldJson() {
  if (globalOpts.json) return true;
  return !process.stdout.isTTY;
}
function emit(value, opts = {}) {
  if (globalOpts.quiet) {
    if (Array.isArray(value)) {
      for (const row of value) printId(row, opts.idField);
    } else {
      printId(value, opts.idField);
    }
    return;
  }
  if (shouldJson()) {
    process.stdout.write(JSON.stringify(value, null, 2) + "\n");
    return;
  }
  if (Array.isArray(value)) {
    printTable(value);
  } else if (value && typeof value === "object") {
    printRecord(value);
  } else {
    process.stdout.write(String(value) + "\n");
  }
}
function printId(value, idField = "id") {
  if (value && typeof value === "object" && idField in value) {
    const id = value[idField];
    if (id !== void 0 && id !== null) {
      process.stdout.write(String(id) + "\n");
    }
  }
}
function printTable(rows) {
  if (rows.length === 0) {
    process.stderr.write("(no results)\n");
    return;
  }
  const keys2 = preferredKeys(rows);
  const widths = keys2.map(
    (k) => Math.max(k.length, ...rows.map((r) => formatCell(r[k]).length))
  );
  const header = keys2.map((k, i) => k.padEnd(widths[i])).join("  ");
  const sep = widths.map((w) => "\u2500".repeat(w)).join("  ");
  process.stdout.write(header + "\n");
  process.stdout.write(sep + "\n");
  for (const row of rows) {
    const line = keys2.map((k, i) => formatCell(row[k]).padEnd(widths[i])).join("  ");
    process.stdout.write(line + "\n");
  }
}
function preferredKeys(rows) {
  const first = rows.find((r) => r && typeof r === "object");
  if (!first) return [];
  const all = Object.keys(first);
  const priority = ["id", "name", "email", "url", "status", "subject", "channel", "priority", "event", "events", "scopes", "key_prefix", "created_at"];
  const out = [];
  for (const k of priority) if (all.includes(k)) out.push(k);
  for (const k of all) {
    if (out.includes(k)) continue;
    const v = first[k];
    if (v === null) continue;
    if (typeof v === "object") continue;
    out.push(k);
  }
  return out.slice(0, 8);
}
function printRecord(obj) {
  const keys2 = Object.keys(obj);
  const w = Math.max(...keys2.map((k) => k.length));
  for (const k of keys2) {
    const v = obj[k];
    const s = v === null || v === void 0 ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    process.stdout.write(`${k.padEnd(w)}  ${s}
`);
  }
}
function formatCell(v) {
  if (v === null || v === void 0) return "";
  if (Array.isArray(v)) return v.join(",");
  if (typeof v === "object") return "{\u2026}";
  const s = String(v);
  return s.length > 60 ? s.slice(0, 57) + "\u2026" : s;
}
function logInfo(msg) {
  if (globalOpts.quiet) return;
  process.stderr.write(msg + "\n");
}
function logError(err) {
  if (shouldJson()) {
    const payload = {
      error: err.message,
      code: err.code ?? "UNKNOWN"
    };
    const ce = err;
    if (ce.requestId) payload["request_id"] = ce.requestId;
    if (ce.statusCode) payload["status_code"] = ce.statusCode;
    if (ce.issues) payload["issues"] = ce.issues;
    process.stderr.write(JSON.stringify(payload) + "\n");
  } else {
    process.stderr.write(`error: ${err.message}
`);
    const ce = err;
    if (ce.code) process.stderr.write(`  code: ${ce.code}
`);
    if (ce.requestId) process.stderr.write(`  request_id: ${ce.requestId}
`);
    if (ce.issues?.length) {
      for (const issue of ce.issues) {
        process.stderr.write(`  - ${issue.path}: ${issue.message}
`);
      }
    }
  }
}

// src/lib/config.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
var CONFIG_PATH = join(homedir(), ".rogeriq", "config.json");
var DEFAULT_API_BASE = "https://api.rogeriq.com";
function readFile() {
  if (!existsSync(CONFIG_PATH)) return {};
  try {
    const raw = readFileSync(CONFIG_PATH, "utf8");
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function writeFile(cfg) {
  const dir = dirname(CONFIG_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 448 });
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  try {
    chmodSync(CONFIG_PATH, 384);
  } catch {
  }
}
function loadConfig() {
  const file = readFile();
  return {
    apiKey: process.env["RIQ_API_KEY"] || file.apiKey,
    apiBase: process.env["RIQ_API_BASE"] || file.apiBase || DEFAULT_API_BASE,
    orgId: process.env["RIQ_ORG_ID"] || file.orgId,
    projectId: process.env["RIQ_PROJECT_ID"] || file.projectId,
    email: file.email
  };
}
function saveConfig(updates) {
  const current = readFile();
  const merged = { ...current, ...updates };
  writeFile(merged);
  return merged;
}
function clearConfig() {
  writeFile({});
}
function configPath() {
  return CONFIG_PATH;
}

// src/lib/api-client.ts
var DEFAULT_MAX_RETRIES = 2;
var DEFAULT_TIMEOUT_MS = 3e4;
var MAX_RETRY_AFTER_SECONDS = 30;
var TRANSIENT_5XX_STATUSES = /* @__PURE__ */ new Set([500, 502, 503, 504]);
var ApiClient = class {
  apiBase;
  apiKey;
  maxRetries;
  timeoutMs;
  projectId;
  orgId;
  constructor(opts = {}) {
    const cfg = loadConfig();
    this.apiBase = (opts.apiBase ?? cfg.apiBase).replace(/\/$/, "");
    this.apiKey = opts.apiKey ?? cfg.apiKey ?? "";
    this.maxRetries = Math.max(0, opts.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.projectId = opts.projectId ?? cfg.projectId;
    this.orgId = cfg.orgId;
    if (!this.apiKey) {
      throw new CliError(
        "No API key configured. Run `rogeriq auth login --api-key riq_xxx` or set RIQ_API_KEY.",
        "AUTH_REQUIRED",
        3
      );
    }
  }
  async request(method, path, body, init = {}) {
    const url = path.startsWith("http") ? path : `${this.apiBase}${path}`;
    const headers = {
      "X-API-Key": this.apiKey,
      "User-Agent": `rogeriq-cli/1.0.0 node/${process.versions.node}`,
      "Accept": "application/json",
      ...init.headers
    };
    if (body !== void 0) headers["Content-Type"] = "application/json";
    const serializedBody = body === void 0 ? void 0 : JSON.stringify(body);
    const callerSignal = init.signal ?? void 0;
    const mayRepeat = method.toUpperCase() !== "POST";
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const signal = buildRequestSignal(this.timeoutMs, callerSignal);
      let res;
      try {
        res = await fetch(url, {
          ...init,
          method,
          headers,
          body: serializedBody,
          signal
        });
      } catch (e) {
        if (!callerSignal?.aborted && attempt < this.maxRetries && (mayRepeat || neverConnected(e))) {
          await sleep(computeJitteredBackoffMs(attempt));
          continue;
        }
        throw new CliError(
          `Network error contacting ${url}: ${e instanceof Error ? e.message : String(e)}`,
          "NETWORK_ERROR",
          2
        );
      }
      const requestId = res.headers.get("X-Request-Id") ?? void 0;
      const limit = res.headers.get("X-RateLimit-Limit");
      const remaining = res.headers.get("X-RateLimit-Remaining");
      const resetAt = res.headers.get("X-RateLimit-Reset");
      const rateLimit = limit ? {
        limit: Number(limit),
        remaining: Number(remaining),
        resetAt: Number(resetAt)
      } : void 0;
      const text = await res.text();
      let parsed = void 0;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }
      if (!res.ok) {
        const err = parsed && typeof parsed === "object" ? parsed : {};
        const code = err?.code ?? `HTTP_${res.status}`;
        const message = err?.error ?? `Request failed: ${res.status} ${res.statusText}`;
        const exitCode = res.status === 401 || res.status === 403 ? 3 : res.status === 429 ? 4 : 2;
        const retryAfter = resolveRetryAfterSeconds(err?.retry_after, res.headers.get("Retry-After"));
        const canRetry = attempt < this.maxRetries && !callerSignal?.aborted;
        if (canRetry && res.status === 429) {
          if (retryAfter !== void 0 && retryAfter > MAX_RETRY_AFTER_SECONDS) {
            const ce2 = new CliError(message, code, exitCode);
            ce2.requestId = requestId;
            ce2.statusCode = res.status;
            ce2.issues = err?.issues;
            throw ce2;
          }
          const delayMs = retryAfter !== void 0 ? retryAfter === 0 ? 0 : retryAfter * 1e3 + Math.floor(Math.random() * 100) : computeJitteredBackoffMs(attempt);
          await sleep(delayMs);
          continue;
        }
        if (canRetry && mayRepeat && TRANSIENT_5XX_STATUSES.has(res.status)) {
          const delayMs = retryAfter !== void 0 && retryAfter <= MAX_RETRY_AFTER_SECONDS ? retryAfter === 0 ? 0 : retryAfter * 1e3 + Math.floor(Math.random() * 100) : computeJitteredBackoffMs(attempt);
          await sleep(delayMs);
          continue;
        }
        const ce = new CliError(message, code, exitCode);
        ce.requestId = requestId;
        ce.statusCode = res.status;
        ce.issues = err?.issues;
        throw ce;
      }
      const data = parsed?.data;
      return { data, raw: parsed, status: res.status, requestId, rateLimit };
    }
    throw new CliError(`Request failed after ${this.maxRetries + 1} attempts`, "RETRY_EXHAUSTED", 2);
  }
  get(path) {
    return this.request("GET", path);
  }
  post(path, body) {
    return this.request("POST", path, body);
  }
  patch(path, body) {
    return this.request("PATCH", path, body);
  }
  put(path, body) {
    return this.request("PUT", path, body);
  }
  del(path) {
    return this.request("DELETE", path);
  }
  requireProject() {
    if (!this.projectId) {
      throw new CliError(
        "No project selected. Run `rogeriq projects use <id>`, pass --project <id>, or set RIQ_PROJECT_ID.",
        "PROJECT_REQUIRED",
        1
      );
    }
    return this.projectId;
  }
  requireOrg() {
    if (!this.orgId) {
      throw new CliError(
        "No org selected. Run `rogeriq orgs use <id>` or set RIQ_ORG_ID.",
        "ORG_REQUIRED",
        1
      );
    }
    return this.orgId;
  }
};
function buildRequestSignal(timeoutMs, callerSignal) {
  const timeoutSignal = timeoutMs > 0 && typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(timeoutMs) : void 0;
  if (callerSignal && timeoutSignal) {
    if (typeof AbortSignal.any === "function") {
      return AbortSignal.any([callerSignal, timeoutSignal]);
    }
    return callerSignal;
  }
  return callerSignal ?? timeoutSignal;
}
function resolveRetryAfterSeconds(bodyRetryAfter, headerValue) {
  if (typeof bodyRetryAfter === "number" && Number.isFinite(bodyRetryAfter) && bodyRetryAfter >= 0) {
    return bodyRetryAfter;
  }
  if (!headerValue) return void 0;
  const trimmed = headerValue.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const secs = Number(trimmed);
    return Number.isFinite(secs) && secs >= 0 ? secs : void 0;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1e3));
  }
  return void 0;
}
function neverConnected(error) {
  const cause = error?.cause;
  const tries = cause?.errors ?? (cause ? [cause] : []);
  return tries.length > 0 && tries.every((t) => t.syscall === "connect" || t.syscall === "getaddrinfo" || t.code === "UND_ERR_CONNECT_TIMEOUT");
}
function computeJitteredBackoffMs(attempt) {
  const baseMs = 200 * Math.pow(2, attempt);
  const jitterMs = Math.floor(Math.random() * 150);
  return baseMs + jitterMs;
}
function sleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((r) => setTimeout(r, ms));
}

// src/lib/device-auth.ts
import { spawn } from "node:child_process";
import { hostname, userInfo } from "node:os";
async function runDeviceFlow(opts) {
  const base = opts.apiBase.replace(/\/$/, "");
  const clientName = opts.clientName ?? defaultClientName();
  const codeRes = await fetch(`${base}/api/auth/device/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: clientName })
  });
  if (!codeRes.ok) {
    throw new CliError(
      `Failed to start device flow: ${codeRes.status} ${codeRes.statusText}`,
      "DEVICE_CODE_FAILED",
      2
    );
  }
  const codeBody = await codeRes.json();
  opts.onPrompt?.({
    userCode: codeBody.user_code,
    verificationUri: codeBody.verification_uri,
    verificationUriComplete: codeBody.verification_uri_complete
  });
  if (!opts.noBrowser) {
    openBrowser(codeBody.verification_uri_complete);
  }
  const intervalMs = Math.max(1, opts.pollInterval ?? codeBody.interval) * 1e3;
  const deadline = Date.now() + (opts.timeoutSeconds ?? 600) * 1e3;
  let interval = intervalMs;
  let attempt = 0;
  while (Date.now() < deadline) {
    attempt += 1;
    opts.onPoll?.(attempt);
    await sleep2(interval);
    const res = await fetch(`${base}/api/auth/device/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_code: codeBody.device_code })
    });
    if (res.status === 202) {
      const pending = await safeJson(res);
      if (pending?.interval) interval = Math.max(1, pending.interval) * 1e3;
      continue;
    }
    if (res.status === 429) {
      const body = await safeJson(res);
      if (body?.interval) interval = Math.max(1, body.interval) * 1e3;
      else interval = Math.min(6e4, interval * 2);
      continue;
    }
    if (res.status === 410) {
      throw new CliError(
        "Device code expired. Run `rogeriq auth login` again.",
        "DEVICE_CODE_EXPIRED",
        3
      );
    }
    if (res.status === 403) {
      throw new CliError(
        "Authorization denied.",
        "ACCESS_DENIED",
        3
      );
    }
    if (!res.ok) {
      const body = await safeJson(res);
      throw new CliError(
        body?.error ?? `Device flow failed: ${res.status} ${res.statusText}`,
        body?.code ?? `HTTP_${res.status}`,
        2
      );
    }
    const token = await res.json();
    const apiKey = token.access_token ?? token.api_key;
    if (!apiKey) {
      throw new CliError("Server returned no API key", "MISSING_API_KEY", 2);
    }
    return { apiKey, orgId: token.org_id, scopes: token.scopes };
  }
  throw new CliError(
    "Timed out waiting for browser authorization (10 minutes).",
    "DEVICE_FLOW_TIMEOUT",
    3
  );
}
function defaultClientName() {
  try {
    return `rogeriq-cli (${userInfo().username}@${hostname()})`.slice(0, 100);
  } catch {
    return "rogeriq-cli";
  }
}
function openBrowser(url) {
  const platform = process.platform;
  const cmd = platform === "darwin" ? "open" : platform === "win32" ? "cmd" : "xdg-open";
  const args = platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => {
    });
    child.unref();
  } catch {
  }
}
function sleep2(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

// src/commands/auth.ts
var DEFAULT_API_BASE2 = "https://api.rogeriq.com";
var auth = {
  summary: "Manage CLI authentication",
  subcommands: {
    login: {
      summary: "Browser-based login (or pass --api-key for CI / scripting)",
      usage: "rogeriq auth login [--api-key riq_xxx] [--no-browser] [--api-base https://api.rogeriq.com]",
      flags: [
        { name: "api-key", type: "string" },
        { name: "api-base", type: "string" },
        { name: "no-browser", type: "boolean" },
        { name: "client-name", type: "string" }
      ],
      async run({ flags }) {
        const apiBase = flags["api-base"] ?? loadConfig().apiBase ?? DEFAULT_API_BASE2;
        const apiKey = flags["api-key"];
        if (apiKey) {
          await loginWithApiKey({ apiKey, apiBase });
          return;
        }
        await loginWithBrowser({
          apiBase,
          noBrowser: flags["no-browser"] === true,
          clientName: flags["client-name"]
        });
      }
    },
    logout: {
      summary: "Clear stored API key",
      run() {
        clearConfig();
        logInfo(`Cleared ${configPath()}.`);
        emit({ ok: true });
      }
    },
    whoami: {
      summary: "Show current API key + default org/project",
      async run() {
        const cfg = loadConfig();
        if (!cfg.apiKey) {
          throw new CliError(
            "Not logged in. Run `rogeriq auth login`.",
            "NOT_LOGGED_IN",
            3
          );
        }
        const client = new ApiClient();
        const orgsRes = await client.get("/api/orgs");
        const list = orgsRes.raw?.data ?? [];
        emit({
          api_key_prefix: cfg.apiKey.slice(0, 12) + "...",
          api_base: cfg.apiBase,
          org_id: cfg.orgId ?? null,
          project_id: cfg.projectId ?? null,
          orgs: list
        });
      }
    }
  }
};
async function loginWithApiKey({ apiKey, apiBase }) {
  if (!apiKey.startsWith("riq_")) {
    throw new CliError("API key must start with riq_", "INVALID_API_KEY", 1);
  }
  saveConfig({ apiKey, apiBase });
  const client = new ApiClient();
  const me = await client.get("/api/orgs");
  const list = me.raw?.data ?? [];
  if (list[0]?.id) saveConfig({ orgId: list[0].id });
  logInfo(`Saved API key to ${configPath()}.`);
  emit({ ok: true, org_id: list[0]?.id ?? null });
}
async function loginWithBrowser(opts) {
  const result = await runDeviceFlow({
    apiBase: opts.apiBase,
    noBrowser: opts.noBrowser,
    clientName: opts.clientName,
    onPrompt: ({ userCode, verificationUri, verificationUriComplete }) => {
      const sep = "\u2500".repeat(40);
      process.stderr.write(`
${sep}
`);
      process.stderr.write(`  Open this URL in your browser:
`);
      process.stderr.write(`    ${verificationUriComplete}

`);
      process.stderr.write(`  Or visit ${verificationUri}
`);
      process.stderr.write(`  and enter code:  ${userCode}
`);
      process.stderr.write(`${sep}

`);
      if (opts.noBrowser) {
        process.stderr.write("  (Skipping browser open: --no-browser)\n\n");
      } else {
        process.stderr.write("  Opening browser\u2026\n\n");
      }
    },
    onPoll: (attempt) => {
      if (attempt === 1) process.stderr.write("Waiting for authorization\u2026\n");
    }
  });
  saveConfig({
    apiKey: result.apiKey,
    apiBase: opts.apiBase,
    orgId: result.orgId
  });
  logInfo(`
Authorized. Saved API key to ${configPath()}.`);
  emit({
    ok: true,
    org_id: result.orgId ?? null,
    scopes: result.scopes ?? null,
    api_key_prefix: result.apiKey.slice(0, 12) + "..."
  });
}

// src/commands/config.ts
var KEYS = ["apiKey", "apiBase", "orgId", "projectId"];
var config = {
  summary: "View / set CLI config (~/.rogeriq/config.json)",
  subcommands: {
    get: {
      summary: "Print current config (apiKey redacted)",
      run() {
        const cfg = loadConfig();
        emit({
          ...cfg,
          apiKey: cfg.apiKey ? cfg.apiKey.slice(0, 12) + "..." : null,
          path: configPath()
        });
      }
    },
    set: {
      summary: "Set a config key (apiKey | apiBase | orgId | projectId)",
      usage: "rogeriq config set <key> <value>",
      async run({ positional }) {
        const [key, value] = positional;
        if (!key || !value) throw new CliError("Usage: rogeriq config set <key> <value>", "BAD_USAGE", 1);
        if (!KEYS.includes(key)) {
          throw new CliError(`Unknown key. One of: ${KEYS.join(", ")}`, "BAD_KEY", 1);
        }
        saveConfig({ [key]: value });
        logInfo(`Saved ${key}.`);
        emit({ ok: true });
      }
    },
    path: {
      summary: "Print config file path",
      run() {
        process.stdout.write(configPath() + "\n");
      }
    }
  }
};

// src/commands/orgs.ts
var orgs = {
  summary: "Manage organizations",
  subcommands: {
    list: {
      summary: "List organizations you belong to",
      async run() {
        const client = new ApiClient();
        const res = await client.get("/api/orgs");
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Show one organization with members",
      usage: "rogeriq orgs get <org-id>",
      async run({ positional }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq orgs get <org-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const res = await client.get(`/api/orgs/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create a new organization",
      usage: "rogeriq orgs create <name>",
      async run({ positional }) {
        const [name] = positional;
        if (!name) throw new CliError("Usage: rogeriq orgs create <name>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const res = await client.post("/api/orgs", { name });
        emit(res.raw?.data ?? res.raw);
      }
    },
    use: {
      summary: "Set default org for future commands",
      usage: "rogeriq orgs use <org-id>",
      async run({ positional }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq orgs use <org-id>", "BAD_USAGE", 1);
        saveConfig({ orgId: id });
        logInfo(`Default org set to ${id}`);
        emit({ ok: true, org_id: id });
      }
    },
    members: {
      summary: "List members of an org",
      usage: "rogeriq orgs members [--org <id>]",
      flags: [{ name: "org", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        const res = await client.get(`/api/orgs/${orgId}/members`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/projects.ts
var projects = {
  summary: "Manage projects (a project is the unit of data isolation)",
  subcommands: {
    list: {
      summary: "List projects in current org",
      flags: [{ name: "org", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        const res = await client.get(`/api/v1/orgs/${orgId}/projects`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get one project",
      usage: "rogeriq projects get <project-id>",
      flags: [{ name: "org", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects get <project-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        const res = await client.get(`/api/v1/orgs/${orgId}/projects/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create a new project",
      usage: "rogeriq projects create <name> [--slug ...] [--domain ...]",
      flags: [
        { name: "org", type: "string" },
        { name: "slug", type: "string" },
        { name: "domain", type: "string" }
      ],
      async run({ positional, flags }) {
        const [name] = positional;
        if (!name) throw new CliError("Usage: rogeriq projects create <name>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        const body = { name };
        if (flags["slug"]) body["slug"] = flags["slug"];
        if (flags["domain"]) body["domain"] = flags["domain"];
        const res = await client.post(`/api/v1/orgs/${orgId}/projects`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    update: {
      summary: "Update a project",
      usage: "rogeriq projects update <project-id> [--name ...] [--domain ...] [--agent-mode autopilot|copilot|assist] [--ai-model ...]",
      flags: [
        { name: "org", type: "string" },
        { name: "name", type: "string" },
        { name: "domain", type: "string" },
        { name: "agent-mode", type: "string" },
        { name: "ai-model", type: "string" }
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects update <project-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        const body = {};
        if (flags["name"]) body["name"] = flags["name"];
        if (flags["domain"]) body["domain"] = flags["domain"];
        if (flags["agent-mode"]) body["agent_mode"] = flags["agent-mode"];
        if (flags["ai-model"]) body["ai_model"] = flags["ai-model"];
        if (Object.keys(body).length === 0) {
          throw new CliError("Provide at least one --name/--domain/--agent-mode/--ai-model", "NO_UPDATES", 1);
        }
        const res = await client.patch(`/api/v1/orgs/${orgId}/projects/${id}`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    delete: {
      summary: "Delete a project (owner only)",
      usage: "rogeriq projects delete <project-id>",
      flags: [{ name: "org", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects delete <project-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        await client.del(`/api/v1/orgs/${orgId}/projects/${id}`);
        emit({ ok: true, deleted: id });
      }
    },
    use: {
      summary: "Set default project for future commands",
      usage: "rogeriq projects use <project-id>",
      async run({ positional }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects use <project-id>", "BAD_USAGE", 1);
        saveConfig({ projectId: id });
        logInfo(`Default project set to ${id}`);
        emit({ ok: true, project_id: id });
      }
    }
  }
};

// src/commands/keys.ts
var keys = {
  summary: "Manage API keys",
  subcommands: {
    list: {
      summary: "List API keys for current org",
      flags: [{ name: "org", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        const res = await client.get(`/api/orgs/${orgId}/api-keys`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create an API key. Raw key returned ONCE \u2014 copy it now.",
      usage: "rogeriq keys create <name> [--scopes read,write,admin | --scopes kb:write,agent:read,...] [--expires-days 90]",
      flags: [
        { name: "org", type: "string" },
        { name: "scopes", type: "string" },
        { name: "expires-days", type: "string" }
      ],
      async run({ positional, flags }) {
        const [name] = positional;
        if (!name) throw new CliError("Usage: rogeriq keys create <name>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        const scopes = flags["scopes"]?.split(",").map((s) => s.trim()) ?? ["read", "write"];
        const body = { name, scopes };
        if (flags["expires-days"]) body["expires_in_days"] = Number(flags["expires-days"]);
        const res = await client.post(`/api/orgs/${orgId}/api-keys`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    revoke: {
      summary: "Revoke an API key",
      usage: "rogeriq keys revoke <key-id>",
      flags: [{ name: "org", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq keys revoke <key-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = flags["org"] ?? client.requireOrg();
        await client.del(`/api/orgs/${orgId}/api-keys/${id}`);
        emit({ ok: true, revoked: id });
      }
    }
  }
};

// src/commands/conversations.ts
function buildQuery(params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : "";
}
var FOLDERS = ["waiting", "mine", "unassigned", "assigned", "open", "pending", "snoozed", "closed", "spam", "all", "chat", "needs_attention", "drafts"];
var SORTS = ["created_at", "updated_at", "subject", "status", "priority", "channel", "snoozed_until", "waiting_since", "waited"];
function oneOf(flags, name, known) {
  const value = flags[name];
  if (value && !known.includes(value)) {
    throw new CliError(`Unknown --${name} "${value}". Use one of: ${known.join(", ")}`, "BAD_USAGE", 1);
  }
  return value;
}
var conversations = {
  summary: "Manage tickets / conversations",
  subcommands: {
    list: {
      summary: "List conversations (uses v1 public API)",
      usage: `rogeriq conversations list [--folder waiting] [--sort waited] [--order asc|desc] [--status open|snoozed|resolved|closed] [--priority ...] [--channel ...] [--q 'search'] [--limit 50] [--cursor ...]

--folder  ${FOLDERS.join(", ")}
--sort    ${SORTS.join(", ")}

Who has waited longest comes first with --folder waiting --sort waited.
--sort waiting_since puts the urgent ones before them. Both ignore --order.`,
      flags: [
        { name: "folder", type: "string" },
        { name: "sort", type: "string" },
        { name: "order", type: "string" },
        { name: "status", type: "string" },
        { name: "priority", type: "string" },
        { name: "channel", type: "string" },
        { name: "assigned-to", type: "string" },
        { name: "contact", type: "string" },
        { name: "q", type: "string" },
        { name: "limit", type: "string" },
        { name: "cursor", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = buildQuery({
          folder: oneOf(flags, "folder", FOLDERS),
          sort: oneOf(flags, "sort", SORTS),
          order: oneOf(flags, "order", ["asc", "desc"]),
          status: flags["status"],
          priority: flags["priority"],
          channel: flags["channel"],
          assigned_to: flags["assigned-to"],
          contact_id: flags["contact"],
          q: flags["q"],
          limit: flags["limit"],
          cursor: flags["cursor"]
        });
        const res = await client.get(`/api/v1/projects/${pid}/conversations${qs}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get one conversation (with recent messages)",
      usage: "rogeriq conversations get <conversation-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/conversations/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create a conversation",
      usage: "rogeriq conversations create [--subject ...] [--contact <id>] [--channel api]",
      flags: [
        { name: "subject", type: "string" },
        { name: "contact", type: "string" },
        { name: "channel", type: "string" },
        { name: "priority", type: "string" },
        { name: "tags", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {};
        if (flags["subject"]) body["subject"] = flags["subject"];
        if (flags["contact"]) body["contact_id"] = flags["contact"];
        if (flags["channel"]) body["channel"] = flags["channel"];
        if (flags["priority"]) body["priority"] = flags["priority"];
        if (flags["tags"]) body["tags"] = flags["tags"].split(",");
        const res = await client.post(`/api/v1/projects/${pid}/conversations`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    update: {
      summary: "Update a conversation (subject/status/priority/assignee/tags)",
      usage: "rogeriq conversations update <id> [--status ...] [--priority ...] [--assigned-to <user-id>] [--tags a,b]",
      flags: [
        { name: "subject", type: "string" },
        { name: "status", type: "string" },
        { name: "priority", type: "string" },
        { name: "assigned-to", type: "string" },
        { name: "tags", type: "string" }
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations update <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {};
        if (flags["subject"]) body["subject"] = flags["subject"];
        if (flags["status"]) body["status"] = flags["status"];
        if (flags["priority"]) body["priority"] = flags["priority"];
        if (flags["assigned-to"]) body["assigned_to"] = flags["assigned-to"];
        if (flags["tags"]) body["tags"] = flags["tags"].split(",");
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const res = await client.patch(`/api/v1/projects/${pid}/conversations/${id}`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    reply: {
      summary: "Send a reply to a conversation",
      usage: "rogeriq conversations reply <id> <content> [--internal]",
      flags: [
        { name: "internal", type: "boolean" },
        { name: "sender-type", type: "string" }
      ],
      async run({ positional, flags }) {
        const [id, ...rest] = positional;
        const content = rest.join(" ");
        if (!id || !content) throw new CliError("Usage: rogeriq conversations reply <id> <content>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {
          content,
          is_internal: flags["internal"] === true
        };
        if (flags["sender-type"]) body["sender_type"] = flags["sender-type"];
        const res = await client.post(`/api/v1/projects/${pid}/conversations/${id}/messages`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    resolve: {
      summary: "Resolve a conversation",
      usage: "rogeriq conversations resolve <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations resolve <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.patch(`/api/v1/projects/${pid}/conversations/${id}`, { status: "resolved" });
        emit(res.raw?.data ?? res.raw);
      }
    },
    snooze: {
      summary: "Snooze a conversation",
      usage: "rogeriq conversations snooze <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations snooze <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.patch(`/api/v1/projects/${pid}/conversations/${id}`, { status: "snoozed" });
        emit(res.raw?.data ?? res.raw);
      }
    },
    assign: {
      summary: "Assign conversation to a user",
      usage: "rogeriq conversations assign <id> <user-id>",
      async run({ positional, flags }) {
        const [id, userId] = positional;
        if (!id || !userId) throw new CliError("Usage: rogeriq conversations assign <id> <user-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.patch(`/api/v1/projects/${pid}/conversations/${id}`, { assigned_to: userId });
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/messages.ts
var messages = {
  summary: "List / send messages on a conversation",
  subcommands: {
    list: {
      summary: "List messages for a conversation",
      usage: "rogeriq messages list <conversation-id> [--limit 100] [--cursor ...]",
      flags: [
        { name: "limit", type: "string" },
        { name: "cursor", type: "string" }
      ],
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq messages list <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["limit"]) qs.set("limit", flags["limit"]);
        if (flags["cursor"]) qs.set("cursor", flags["cursor"]);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get(`/api/v1/projects/${pid}/conversations/${conv}/messages${suffix}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    send: {
      summary: "Send a message on a conversation",
      usage: "rogeriq messages send <conversation-id> <content> [--internal] [--sender-type system|agent]",
      flags: [
        { name: "internal", type: "boolean" },
        { name: "sender-type", type: "string" }
      ],
      async run({ positional, flags }) {
        const [conv, ...rest] = positional;
        const content = rest.join(" ");
        if (!conv || !content) throw new CliError("Usage: rogeriq messages send <conversation-id> <content>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {
          content,
          is_internal: flags["internal"] === true
        };
        if (flags["sender-type"]) body["sender_type"] = flags["sender-type"];
        const res = await client.post(`/api/v1/projects/${pid}/conversations/${conv}/messages`, body);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/contacts.ts
var contacts = {
  summary: "Manage contacts (people on the customer side)",
  subcommands: {
    list: {
      summary: "List contacts",
      usage: "rogeriq contacts list [--q 'search'] [--email ...] [--external-id ...] [--limit 50] [--cursor ...]",
      flags: [
        { name: "q", type: "string" },
        { name: "email", type: "string" },
        { name: "external-id", type: "string" },
        { name: "limit", type: "string" },
        { name: "cursor", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["q"]) qs.set("q", flags["q"]);
        if (flags["email"]) qs.set("email", flags["email"]);
        if (flags["external-id"]) qs.set("external_id", flags["external-id"]);
        if (flags["limit"]) qs.set("limit", flags["limit"]);
        if (flags["cursor"]) qs.set("cursor", flags["cursor"]);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get(`/api/v1/projects/${pid}/contacts${suffix}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get one contact (with conversation history)",
      usage: "rogeriq contacts get <contact-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq contacts get <contact-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/contacts/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    upsert: {
      summary: "Create or update a contact by email/external_id",
      usage: "rogeriq contacts upsert [--email ...] [--name ...] [--external-id ...] [--phone ...] [--company ...] [--metadata '{...}']",
      flags: [
        { name: "email", type: "string" },
        { name: "name", type: "string" },
        { name: "phone", type: "string" },
        { name: "company", type: "string" },
        { name: "job-title", type: "string" },
        { name: "external-id", type: "string" },
        { name: "metadata", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {};
        if (flags["email"]) body["email"] = flags["email"];
        if (flags["name"]) body["name"] = flags["name"];
        if (flags["phone"]) body["phone"] = flags["phone"];
        if (flags["company"]) body["company"] = flags["company"];
        if (flags["job-title"]) body["job_title"] = flags["job-title"];
        if (flags["external-id"]) body["external_id"] = flags["external-id"];
        if (flags["metadata"]) {
          try {
            body["metadata"] = JSON.parse(flags["metadata"]);
          } catch {
            throw new CliError("--metadata must be valid JSON", "BAD_JSON", 1);
          }
        }
        if (Object.keys(body).length === 0) throw new CliError("Provide at least one field", "NO_FIELDS", 1);
        const res = await client.post(`/api/v1/projects/${pid}/contacts`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    update: {
      summary: "Update a contact",
      usage: "rogeriq contacts update <contact-id> [--name ...] [--email ...] etc",
      flags: [
        { name: "email", type: "string" },
        { name: "name", type: "string" },
        { name: "phone", type: "string" },
        { name: "company", type: "string" },
        { name: "job-title", type: "string" },
        { name: "external-id", type: "string" },
        { name: "metadata", type: "string" }
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq contacts update <contact-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {};
        for (const [src, dst] of [
          ["email", "email"],
          ["name", "name"],
          ["phone", "phone"],
          ["company", "company"],
          ["job-title", "job_title"],
          ["external-id", "external_id"]
        ]) {
          if (flags[src]) body[dst] = flags[src];
        }
        if (flags["metadata"]) {
          try {
            body["metadata"] = JSON.parse(flags["metadata"]);
          } catch {
            throw new CliError("--metadata must be valid JSON", "BAD_JSON", 1);
          }
        }
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const res = await client.patch(`/api/v1/projects/${pid}/contacts/${id}`, body);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/agent.ts
var agent = {
  summary: "AI agent: status, config, respond, classify",
  subcommands: {
    status: {
      summary: "Show agent status (mode, model, recent activity)",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/agent/status`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    config: {
      summary: "Get or update agent config",
      usage: "rogeriq agent config [--mode off|autopilot|copilot|assist] [--model openai/gpt-4o] [--tone ...] [--persona ...]",
      flags: [
        { name: "mode", type: "string" },
        { name: "model", type: "string" },
        { name: "persona", type: "string" },
        { name: "tone", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {};
        if (flags["mode"]) {
          const mode = String(flags["mode"]);
          if (!["off", "autopilot", "copilot", "assist"].includes(mode)) {
            throw new CliError(
              `Invalid --mode "${mode}". Expected one of: off, autopilot, copilot, assist`,
              "INVALID_MODE",
              1
            );
          }
          body["agent_mode"] = mode;
        }
        if (flags["model"]) body["ai_model"] = flags["model"];
        const settings = {};
        if (flags["tone"]) settings["tone"] = flags["tone"];
        if (flags["persona"]) settings["persona"] = flags["persona"];
        if (Object.keys(settings).length > 0) {
          body["settings"] = settings;
        }
        if (Object.keys(body).length === 0) {
          const res2 = await client.get(`/api/v1/projects/${pid}/agent/config`);
          emit(res2.raw?.data ?? res2.raw);
          return;
        }
        const res = await client.patch(`/api/v1/projects/${pid}/agent/config`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    models: {
      summary: "List available LLM models",
      async run() {
        const client = new ApiClient();
        try {
          const res = await client.get(`/api/v1/models`);
          emit(res.raw?.data ?? res.raw);
        } catch (err) {
          if (err instanceof CliError && err.statusCode === 404) {
            const res = await client.get(`/api/projects/models`);
            emit(res.raw?.data ?? res.raw);
            return;
          }
          throw err;
        }
      }
    },
    respond: {
      summary: "Trigger AI to draft / send a response on a conversation",
      usage: "rogeriq agent respond <conversation-id>",
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq agent respond <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/agent/respond`, {
          conversation_id: conv
        });
        emit(res.raw?.data ?? res.raw);
      }
    },
    classify: {
      summary: "Classify a conversation (intent, sentiment, priority)",
      usage: "rogeriq agent classify <conversation-id>",
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq agent classify <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/agent/classify`, {
          conversation_id: conv
        });
        emit(res.raw?.data ?? res.raw);
      }
    },
    suggest: {
      summary: "Generate suggested replies for a conversation",
      usage: "rogeriq agent suggest <conversation-id>",
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq agent suggest <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/agent/suggest`, {
          conversation_id: conv
        });
        emit(res.raw?.data ?? res.raw);
      }
    },
    "knowledge-map": {
      summary: "Show what the agent knows (knowledge map)",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/agent/knowledge-map`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/kb.ts
import { readFileSync as readFileSync2, statSync } from "node:fs";
var kb = {
  summary: "Knowledge base: articles, search, ingest, crawl",
  subcommands: {
    list: {
      summary: "List KB articles",
      flags: [{ name: "limit", type: "string" }, { name: "cursor", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["limit"]) qs.set("limit", flags["limit"]);
        if (flags["cursor"]) qs.set("cursor", flags["cursor"]);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get(`/api/v1/projects/${pid}/kb/articles${suffix}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get one article",
      usage: "rogeriq kb get <article-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb get <article-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/kb/articles/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create an article",
      usage: "rogeriq kb create --title 'Title' [--content-file path.md] [--content 'inline'] [--category ...] [--status draft|published]",
      flags: [
        { name: "title", type: "string" },
        { name: "content", type: "string" },
        { name: "content-file", type: "string" },
        { name: "category", type: "string" },
        { name: "category-id", type: "string" },
        { name: "status", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const title = flags["title"];
        if (!title) throw new CliError("--title is required", "MISSING_TITLE", 1);
        let content = flags["content"];
        if (flags["content-file"]) content = readFileSync2(flags["content-file"], "utf8");
        if (!content) throw new CliError("--content or --content-file is required", "MISSING_CONTENT", 1);
        const body = { title, content };
        const category = flags["category"] ?? flags["category-id"];
        if (category) body["category"] = category;
        if (flags["status"]) body["status"] = flags["status"];
        const res = await client.post(`/api/v1/projects/${pid}/kb/articles`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    update: {
      summary: "Update an article",
      usage: "rogeriq kb update <id> [--title ...] [--content-file ...] [--category ...] [--status published|draft]",
      flags: [
        { name: "title", type: "string" },
        { name: "content", type: "string" },
        { name: "content-file", type: "string" },
        { name: "category", type: "string" },
        { name: "category-id", type: "string" },
        { name: "status", type: "string" }
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb update <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {};
        if (flags["title"]) body["title"] = flags["title"];
        if (flags["content-file"]) body["content"] = readFileSync2(flags["content-file"], "utf8");
        else if (flags["content"]) body["content"] = flags["content"];
        const category = flags["category"] ?? flags["category-id"];
        if (category) body["category"] = category;
        if (flags["status"]) body["status"] = flags["status"];
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const res = await client.patch(`/api/v1/projects/${pid}/kb/articles/${id}`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    delete: {
      summary: "Delete an article",
      usage: "rogeriq kb delete <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb delete <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        await client.del(`/api/v1/projects/${pid}/kb/articles/${id}`);
        emit({ ok: true, deleted: id });
      }
    },
    publish: {
      summary: "Publish an article",
      usage: "rogeriq kb publish <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb publish <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/kb/articles/${id}/publish`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    search: {
      summary: "Search KB by query",
      usage: "rogeriq kb search 'how to refund'",
      async run({ positional, flags }) {
        const q = positional.join(" ");
        if (!q) throw new CliError("Usage: rogeriq kb search <query>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/kb/search?q=${encodeURIComponent(q)}`);
        emit(res.raw?.data ?? res.raw, { idField: "sourceId" });
      }
    },
    "ingest-url": {
      summary: "Ingest a URL into the knowledge base",
      usage: "rogeriq kb ingest-url <url> [--category <cat>] [--status draft|published]",
      flags: [
        { name: "category", type: "string" },
        { name: "status", type: "string" }
      ],
      async run({ positional, flags }) {
        const [url] = positional;
        if (!url) throw new CliError("Usage: rogeriq kb ingest-url <url> [--category <cat>] [--status draft|published]", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = { url };
        if (flags["category"]) body["category"] = flags["category"];
        if (flags["status"]) body["status"] = flags["status"];
        const res = await client.post(`/api/v1/projects/${pid}/kb/ingest-url`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    ingest: {
      summary: "Ingest a URL or file as a KB article",
      usage: "rogeriq kb ingest <url-or-file> [--category <cat>] [--status draft|published]",
      flags: [
        { name: "category", type: "string" },
        { name: "status", type: "string" }
      ],
      async run({ positional, flags }) {
        const [target] = positional;
        if (!target) throw new CliError("Usage: rogeriq kb ingest <url-or-file>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const isUrl = /^https?:\/\//.test(target);
        if (isUrl) {
          const body = { url: target };
          if (flags["category"]) body["category"] = flags["category"];
          if (flags["status"]) body["status"] = flags["status"];
          const res = await client.post(`/api/v1/projects/${pid}/kb/ingest-url`, body);
          emit(res.raw?.data ?? res.raw);
        } else {
          statSync(target);
          const content = readFileSync2(target, "utf8");
          const title = target.split("/").pop().replace(/\.[^.]+$/, "");
          const body = { title, content };
          if (flags["category"]) body["category"] = flags["category"];
          if (flags["status"]) body["status"] = flags["status"];
          const res = await client.post(`/api/v1/projects/${pid}/kb/articles`, body);
          emit(res.raw?.data ?? res.raw);
        }
      }
    },
    crawl: {
      summary: "Start a site crawl (or list / get job status)",
      usage: "rogeriq kb crawl <url> | rogeriq kb crawl status <job-id> | rogeriq kb crawl list",
      async run({ positional, flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const [arg1, arg2] = positional;
        if (!arg1) throw new CliError("Usage: rogeriq kb crawl <url|status|list>", "BAD_USAGE", 1);
        if (arg1 === "list") {
          const res2 = await client.get(`/api/projects/${pid}/kb/crawl`);
          emit(res2.raw?.data ?? res2.raw);
          return;
        }
        if (arg1 === "status") {
          if (!arg2) throw new CliError("Usage: rogeriq kb crawl status <job-id>", "BAD_USAGE", 1);
          const res2 = await client.get(`/api/projects/${pid}/kb/crawl/${arg2}`);
          emit(res2.raw?.data ?? res2.raw);
          return;
        }
        const res = await client.post(`/api/projects/${pid}/kb/crawl`, { url: arg1 });
        emit(res.raw?.data ?? res.raw);
      }
    },
    categories: {
      summary: "List KB categories",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/projects/${pid}/kb/categories`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/widget.ts
var widget = {
  summary: "Configure the embeddable chat widget",
  subcommands: {
    config: {
      summary: "Get current widget config",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/widget/config`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    set: {
      summary: "Update widget config",
      usage: "rogeriq widget set [--theme light|dark|auto] [--color '#xxxxxx'] [--position bottom-right|bottom-left] [--title '...'] [--subtitle '...'] [--greeting '...'] [--json-patch '{...}']",
      flags: [
        { name: "theme", type: "string" },
        { name: "color", type: "string" },
        { name: "primary-color", type: "string" },
        { name: "position", type: "string" },
        { name: "title", type: "string" },
        { name: "subtitle", type: "string" },
        { name: "greeting", type: "string" },
        { name: "welcome-message", type: "string" },
        { name: "json-patch", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        let body = {};
        if (flags["json-patch"]) {
          try {
            const parsed = JSON.parse(flags["json-patch"]);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("not object");
            }
            body = parsed;
          } catch {
            throw new CliError("--json-patch must be valid JSON", "BAD_JSON", 1);
          }
        }
        if (flags["theme"]) body["theme"] = flags["theme"];
        const color = flags["color"] ?? flags["primary-color"];
        if (color) body["color"] = color;
        if (flags["position"]) body["position"] = flags["position"];
        const greeting = flags["greeting"] ?? flags["welcome-message"];
        if (greeting) body["welcome_message"] = greeting;
        if (flags["title"] || flags["subtitle"]) {
          const existingLabels = body["labels_json"] && typeof body["labels_json"] === "object" && !Array.isArray(body["labels_json"]) ? body["labels_json"] : {};
          const labels = { ...existingLabels };
          if (flags["title"]) labels["chatHeadingTitle"] = flags["title"];
          if (flags["subtitle"]) labels["chatHeadingSublabel"] = flags["subtitle"];
          body["labels_json"] = labels;
        }
        if (Object.keys(body).length === 0) throw new CliError("No fields to update", "NO_UPDATES", 1);
        const res = await client.patch(`/api/v1/projects/${pid}/widget/config`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    snippet: {
      summary: "Print the install snippet (HTML <script>) for the widget",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/projects/${pid}/widget/snippet`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    "custom-fields": {
      summary: "List widget custom fields",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/projects/${pid}/widget/custom-fields`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/integrations.ts
var integrations = {
  summary: "Manage third-party integrations (Slack, Shopify, Stripe, Linear, GitHub, Discord)",
  subcommands: {
    list: {
      summary: "List integrations installed on the current project",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/integrations`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    catalog: {
      summary: "Browse the full integration catalog (installed + available)",
      flags: [
        { name: "q", type: "string" },
        { name: "category", type: "string" },
        { name: "status", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["q"]) qs.set("q", flags["q"]);
        if (flags["category"]) qs.set("category", flags["category"]);
        if (flags["status"]) qs.set("status", flags["status"]);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get(`/api/v1/projects/${pid}/integrations/catalog${suffix}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get catalog entry + install state for one provider",
      usage: "rogeriq integrations get <provider>",
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations get <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/integrations/catalog/${provider}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    connect: {
      summary: "Connect an integration with config/credentials (or return OAuth install URL when no config flags are passed)",
      usage: "rogeriq integrations connect <provider> [--config '<json>'] [--url ...] [--email ...] [--token ...] [--api-key ...] [--secret-key ...] [--publishable-key ...]",
      flags: [
        { name: "config", type: "string" },
        { name: "url", type: "string" },
        { name: "email", type: "string" },
        { name: "token", type: "string" },
        { name: "api-key", type: "string" },
        { name: "secret-key", type: "string" },
        { name: "publishable-key", type: "string" }
      ],
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations connect <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const hasConfigFlags = Boolean(
          flags["config"] !== void 0 || flags["url"] || flags["email"] || flags["token"] || flags["api-key"] || flags["secret-key"] || flags["publishable-key"]
        );
        if (!hasConfigFlags) {
          const res2 = await client.post(`/api/v1/projects/${pid}/integrations/${provider}/install-url`);
          emit(res2.raw?.data ?? res2.raw);
          return;
        }
        let payload = {};
        if (flags["config"] !== void 0) {
          try {
            const parsed = JSON.parse(String(flags["config"]));
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("not object");
            }
            payload = parsed;
          } catch {
            throw new CliError("--config must be a valid JSON object", "BAD_JSON", 1);
          }
        }
        const normalizedProvider = provider.toLowerCase();
        if (flags["url"]) {
          const url = String(flags["url"]);
          payload["url"] = url;
          if (normalizedProvider === "medusa" && !("base_url" in payload) && !("baseUrl" in payload)) {
            payload["base_url"] = url;
          } else if (normalizedProvider === "shopify" && !("shop" in payload)) {
            payload["shop"] = url;
          } else if (normalizedProvider === "jira" && !("domain" in payload)) {
            payload["domain"] = url;
          }
        }
        if (flags["email"]) {
          payload["email"] = String(flags["email"]);
        }
        if (flags["token"]) {
          const token = String(flags["token"]);
          if (normalizedProvider === "github" || normalizedProvider === "shopify") {
            if (!("access_token" in payload) && !("accessToken" in payload)) {
              payload["access_token"] = token;
            }
          } else if (normalizedProvider === "medusa" || normalizedProvider === "jira") {
            if (!("api_token" in payload) && !("apiToken" in payload)) {
              payload["api_token"] = token;
            }
          } else {
            payload["token"] = token;
          }
        }
        if (flags["api-key"]) {
          const apiKey = String(flags["api-key"]);
          payload["api_key"] = apiKey;
          if (normalizedProvider === "medusa" && !("api_token" in payload) && !("apiToken" in payload)) {
            payload["api_token"] = apiKey;
          } else if (normalizedProvider === "shopify" && !("access_token" in payload) && !("accessToken" in payload)) {
            payload["access_token"] = apiKey;
          } else if (normalizedProvider === "github" && !("access_token" in payload) && !("accessToken" in payload)) {
            payload["access_token"] = apiKey;
          } else if (normalizedProvider === "jira" && !("api_token" in payload) && !("apiToken" in payload)) {
            payload["api_token"] = apiKey;
          } else if (normalizedProvider === "linear" && !("apiKey" in payload)) {
            payload["apiKey"] = apiKey;
          } else if (normalizedProvider === "blockchain" && !("etherscan_api_key" in payload) && !("etherscanApiKey" in payload)) {
            payload["etherscan_api_key"] = apiKey;
          }
        }
        if (flags["secret-key"]) {
          const secretKey = String(flags["secret-key"]);
          payload["secret_key"] = secretKey;
          if (normalizedProvider === "stripe" && !("secretKey" in payload)) {
            payload["secretKey"] = secretKey;
          }
        }
        if (flags["publishable-key"]) {
          payload["publishable_key"] = String(flags["publishable-key"]);
        }
        const res = await client.post(`/api/v1/projects/${pid}/integrations/${provider}/connect`, payload);
        emit(res.raw?.data ?? res.raw);
      }
    },
    "install-url": {
      summary: "Get the browser OAuth install URL for a provider",
      usage: "rogeriq integrations install-url <provider>",
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations install-url <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/integrations/${provider}/install-url`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    lifecycle: {
      summary: "Update integration lifecycle (status, display name, sidebar, settings)",
      usage: "rogeriq integrations lifecycle <provider> [--status active|paused] [--display-name ...] [--sidebar true|false] [--settings '{...}']",
      flags: [
        { name: "status", type: "string" },
        { name: "display-name", type: "string" },
        { name: "sidebar", type: "string" },
        { name: "settings", type: "string" }
      ],
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations lifecycle <provider>", "BAD_USAGE", 1);
        const body = {};
        if (flags["status"]) body["status"] = flags["status"];
        if (flags["display-name"]) body["display_name"] = flags["display-name"];
        if (flags["sidebar"]) body["sidebar_enabled"] = flags["sidebar"] === "true";
        if (flags["settings"]) {
          try {
            body["settings"] = JSON.parse(flags["settings"]);
          } catch {
            throw new CliError("--settings must be valid JSON", "BAD_JSON", 1);
          }
        }
        if (Object.keys(body).length === 0) throw new CliError("No lifecycle changes provided", "NO_UPDATES", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.patch(`/api/v1/projects/${pid}/integrations/${provider}/lifecycle`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    disconnect: {
      summary: "Disconnect an integration",
      usage: "rogeriq integrations disconnect <provider>",
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations disconnect <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        await client.del(`/api/v1/projects/${pid}/integrations/${provider}`);
        emit({ ok: true, disconnected: provider });
      }
    }
  }
};

// src/commands/forms.ts
import { readFileSync as readFileSync3 } from "node:fs";
var forms = {
  summary: "Manage public-facing intake forms",
  subcommands: {
    list: {
      summary: "List forms",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/forms`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get one form",
      usage: "rogeriq forms get <form-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/forms/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create a form (pass fields as JSON or file)",
      usage: "rogeriq forms create --name 'Contact us' --fields '[...]' | --fields-file fields.json",
      flags: [
        { name: "name", type: "string" },
        { name: "fields", type: "string" },
        { name: "fields-file", type: "string" },
        { name: "schema", type: "string" },
        { name: "schema-file", type: "string" }
      ],
      async run({ flags }) {
        const name = flags["name"];
        if (!name) throw new CliError("--name required", "MISSING_NAME", 1);
        const fileFlag = flags["fields-file"] ?? flags["schema-file"];
        const rawFlag = flags["fields"] ?? flags["schema"];
        let fields;
        if (fileFlag) {
          try {
            fields = JSON.parse(readFileSync3(fileFlag, "utf8"));
          } catch {
            throw new CliError("--fields-file must contain valid JSON", "BAD_JSON", 1);
          }
        } else if (rawFlag !== void 0) {
          try {
            fields = JSON.parse(rawFlag);
          } catch {
            throw new CliError("--fields must be valid JSON", "BAD_JSON", 1);
          }
        } else {
          throw new CliError("--fields or --fields-file required", "MISSING_FIELDS", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/forms`, { name, fields });
        emit(res.raw?.data ?? res.raw);
      }
    },
    update: {
      summary: "Update a form",
      usage: "rogeriq forms update <id> [--name ...] [--fields '[...]'] [--fields-file fields.json]",
      flags: [
        { name: "name", type: "string" },
        { name: "fields", type: "string" },
        { name: "fields-file", type: "string" },
        { name: "schema", type: "string" },
        { name: "schema-file", type: "string" }
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms update <id>", "BAD_USAGE", 1);
        const body = {};
        if (flags["name"]) body["name"] = flags["name"];
        const fileFlag = flags["fields-file"] ?? flags["schema-file"];
        const rawFlag = flags["fields"] ?? flags["schema"];
        if (fileFlag) {
          try {
            body["fields"] = JSON.parse(readFileSync3(fileFlag, "utf8"));
          } catch {
            throw new CliError("--fields-file must contain valid JSON", "BAD_JSON", 1);
          }
        } else if (rawFlag !== void 0) {
          try {
            body["fields"] = JSON.parse(rawFlag);
          } catch {
            throw new CliError("--fields must be valid JSON", "BAD_JSON", 1);
          }
        }
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.patch(`/api/v1/projects/${pid}/forms/${id}`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    archive: {
      summary: "Archive a form",
      usage: "rogeriq forms archive <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms archive <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/forms/${id}/archive`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    submissions: {
      summary: "List submissions for a form",
      usage: "rogeriq forms submissions <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms submissions <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/forms/${id}/submissions`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/beacons.ts
var beacons = {
  summary: "Manage floating help beacons",
  subcommands: {
    list: {
      summary: "List beacons",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/beacons`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get one beacon",
      usage: "rogeriq beacons get <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq beacons get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/beacons/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create a beacon (provide config JSON)",
      usage: "rogeriq beacons create --name '...' --config '{...}'",
      flags: [
        { name: "name", type: "string" },
        { name: "config", type: "string" }
      ],
      async run({ flags }) {
        const name = flags["name"];
        const cfgStr = flags["config"];
        if (!name) throw new CliError("--name required", "MISSING_NAME", 1);
        const body = { name };
        if (cfgStr) {
          try {
            Object.assign(body, JSON.parse(cfgStr));
          } catch {
            throw new CliError("--config must be valid JSON", "BAD_JSON", 1);
          }
        }
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/beacons`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    update: {
      summary: "Update a beacon",
      usage: "rogeriq beacons update <id> --config '{...}'",
      flags: [{ name: "config", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        const cfgStr = flags["config"];
        if (!id || !cfgStr) throw new CliError("Usage: rogeriq beacons update <id> --config '{...}'", "BAD_USAGE", 1);
        let body;
        try {
          body = JSON.parse(cfgStr);
        } catch {
          throw new CliError("--config must be valid JSON", "BAD_JSON", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.patch(`/api/v1/projects/${pid}/beacons/${id}`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    archive: {
      summary: "Archive a beacon",
      usage: "rogeriq beacons archive <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq beacons archive <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/beacons/${id}/archive`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/webhooks.ts
var webhooks = {
  summary: "Manage outbound webhooks (event subscriptions)",
  subcommands: {
    list: {
      summary: "List webhooks",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/webhooks`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    get: {
      summary: "Get one webhook",
      usage: "rogeriq webhooks get <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/webhooks/${id}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    create: {
      summary: "Create a webhook subscription",
      usage: "rogeriq webhooks create --url https://example.com/hook --events conversation.*,message.created",
      flags: [
        { name: "url", type: "string" },
        { name: "events", type: "string" }
      ],
      async run({ flags }) {
        const url = flags["url"];
        const events = flags["events"];
        if (!url || !events) throw new CliError("--url and --events required", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/webhooks`, {
          url,
          events: events.split(",").map((e) => e.trim())
        });
        emit(res.raw?.data ?? res.raw);
      }
    },
    update: {
      summary: "Update a webhook (url, events, or status)",
      usage: "rogeriq webhooks update <id> [--url ...] [--events ...] [--status active|disabled]",
      flags: [
        { name: "url", type: "string" },
        { name: "events", type: "string" },
        { name: "status", type: "string" }
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks update <id>", "BAD_USAGE", 1);
        const body = {};
        if (flags["url"]) body["url"] = flags["url"];
        if (flags["events"]) body["events"] = flags["events"].split(",").map((e) => e.trim());
        if (flags["status"]) body["status"] = flags["status"];
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.patch(`/api/v1/projects/${pid}/webhooks/${id}`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    delete: {
      summary: "Delete a webhook",
      usage: "rogeriq webhooks delete <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks delete <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        await client.del(`/api/v1/projects/${pid}/webhooks/${id}`);
        emit({ ok: true, deleted: id });
      }
    },
    test: {
      summary: "Fire a sample webhook.test event",
      usage: "rogeriq webhooks test <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks test <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/webhooks/${id}/test`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    deliveries: {
      summary: "List recent deliveries (last 50)",
      usage: "rogeriq webhooks deliveries <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks deliveries <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/webhooks/${id}/deliveries`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    "rotate-secret": {
      summary: "Rotate the HMAC signing secret",
      usage: "rogeriq webhooks rotate-secret <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks rotate-secret <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/webhooks/${id}/rotate-secret`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/analytics.ts
var analytics = {
  summary: "Analytics \u2014 overview, conversation metrics, AI performance",
  subcommands: {
    overview: {
      summary: "Project analytics overview",
      usage: "rogeriq analytics overview [--days 30]",
      flags: [
        { name: "days", type: "string" },
        { name: "period", type: "string" }
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["days"]) {
          qs.set("days", String(flags["days"]));
        } else if (flags["period"]) {
          qs.set("period", String(flags["period"]));
        } else {
          qs.set("days", "30");
        }
        const res = await client.get(`/api/v1/projects/${pid}/analytics/overview?${qs}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    "report-views": {
      summary: "List saved report views",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/projects/${pid}/report-views`);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/drafts.ts
var drafts = {
  summary: "Manage AI-generated reply drafts on conversations",
  subcommands: {
    list: {
      summary: "List pending AI drafts for a conversation",
      usage: "rogeriq drafts list <conv-id>",
      async run({ positional, flags }) {
        const [convId] = positional;
        if (!convId) throw new CliError("Usage: rogeriq drafts list <conv-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/conversations/${convId}/drafts`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    generate: {
      summary: "Generate a new AI draft for a conversation",
      usage: "rogeriq drafts generate <conv-id>",
      async run({ positional, flags }) {
        const [convId] = positional;
        if (!convId) throw new CliError("Usage: rogeriq drafts generate <conv-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/conversations/${convId}/drafts/generate`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    approve: {
      summary: "Approve and send an AI draft",
      usage: "rogeriq drafts approve <conv-id> <draft-id> [--content '...']",
      flags: [
        { name: "content", type: "string" },
        { name: "edited-content", type: "string" }
      ],
      async run({ positional, flags }) {
        const [convId, draftId] = positional;
        if (!convId || !draftId) {
          throw new CliError("Usage: rogeriq drafts approve <conv-id> <draft-id>", "BAD_USAGE", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const editedContent = flags["edited-content"] ?? flags["content"];
        const body = {};
        if (editedContent !== void 0) body["edited_content"] = editedContent;
        const res = await client.post(
          `/api/v1/projects/${pid}/conversations/${convId}/drafts/${draftId}/approve`,
          body
        );
        emit(res.raw?.data ?? res.raw);
      }
    },
    discard: {
      summary: "Discard a pending AI draft",
      usage: "rogeriq drafts discard <conv-id> <draft-id>",
      async run({ positional, flags }) {
        const [convId, draftId] = positional;
        if (!convId || !draftId) {
          throw new CliError("Usage: rogeriq drafts discard <conv-id> <draft-id>", "BAD_USAGE", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(
          `/api/v1/projects/${pid}/conversations/${convId}/drafts/${draftId}/discard`
        );
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/memory.ts
var memory = {
  summary: "Manage project memory entries and customer memory notes",
  subcommands: {
    list: {
      summary: "List project memory entries",
      usage: "rogeriq memory list [--status active|pending|all]",
      flags: [{ name: "status", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["status"]) qs.set("status", String(flags["status"]));
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get(`/api/v1/projects/${pid}/memory${suffix}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    add: {
      summary: "Add a project memory entry",
      usage: "rogeriq memory add --title '...' --content '...' [--category ...]",
      flags: [
        { name: "title", type: "string" },
        { name: "content", type: "string" },
        { name: "category", type: "string" }
      ],
      async run({ flags }) {
        const title = flags["title"];
        const content = flags["content"];
        if (!title) throw new CliError("--title is required", "MISSING_TITLE", 1);
        if (!content) throw new CliError("--content is required", "MISSING_CONTENT", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = { title, content };
        if (flags["category"]) body["category"] = flags["category"];
        const res = await client.post(`/api/v1/projects/${pid}/memory`, body);
        emit(res.raw?.data ?? res.raw);
      }
    },
    delete: {
      summary: "Delete a project memory entry",
      usage: "rogeriq memory delete <memory-id>",
      async run({ positional, flags }) {
        const [memoryId] = positional;
        if (!memoryId) throw new CliError("Usage: rogeriq memory delete <memory-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        await client.del(`/api/v1/projects/${pid}/memory/${memoryId}`);
        emit({ ok: true, deleted: memoryId });
      }
    },
    customer: {
      summary: "Get customer memory for a contact",
      usage: "rogeriq memory customer <contact-id>",
      async run({ positional, flags }) {
        const [contactId] = positional;
        if (!contactId) throw new CliError("Usage: rogeriq memory customer <contact-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.get(`/api/v1/projects/${pid}/contacts/${contactId}/memory`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    "add-note": {
      summary: "Add a manual note to a contact's customer memory",
      usage: "rogeriq memory add-note <contact-id> --note '...'",
      flags: [{ name: "note", type: "string" }],
      async run({ positional, flags }) {
        const [contactId] = positional;
        const note = flags["note"];
        if (!contactId || !note) {
          throw new CliError("Usage: rogeriq memory add-note <contact-id> --note '...'", "BAD_USAGE", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(
          `/api/v1/projects/${pid}/contacts/${contactId}/memory/notes`,
          { note }
        );
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/approvals.ts
var approvals = {
  summary: "Review, approve, or reject pending AI action approvals",
  subcommands: {
    list: {
      summary: "List action approvals",
      usage: "rogeriq approvals list [--status pending|executed|rejected|all]",
      flags: [{ name: "status", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["status"]) qs.set("status", String(flags["status"]));
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get(`/api/v1/projects/${pid}/approvals${suffix}`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    approve: {
      summary: "Approve and execute a pending action",
      usage: "rogeriq approvals approve <action-id>",
      async run({ positional, flags }) {
        const [actionId] = positional;
        if (!actionId) throw new CliError("Usage: rogeriq approvals approve <action-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const res = await client.post(`/api/v1/projects/${pid}/approvals/${actionId}/approve`);
        emit(res.raw?.data ?? res.raw);
      }
    },
    reject: {
      summary: "Reject a pending action",
      usage: "rogeriq approvals reject <action-id> [--reason '...']",
      flags: [{ name: "reason", type: "string" }],
      async run({ positional, flags }) {
        const [actionId] = positional;
        if (!actionId) throw new CliError("Usage: rogeriq approvals reject <action-id> [--reason '...']", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const body = {};
        if (flags["reason"]) body["reason"] = flags["reason"];
        const res = await client.post(`/api/v1/projects/${pid}/approvals/${actionId}/reject`, body);
        emit(res.raw?.data ?? res.raw);
      }
    }
  }
};

// src/commands/status.ts
var status = {
  summary: "One-shot dashboard: open conversations, AI stats, project health",
  subcommands: {
    _default: {
      summary: "Show project status overview",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] });
        const pid = client.requireProject();
        const parts = await Promise.allSettled([
          client.get(`/api/projects/${pid}/conversations/count`),
          client.get(`/api/projects/${pid}/agent/status`),
          client.get(`/api/projects/${pid}/analytics/overview`)
        ]);
        const [conversations2, agent2, analytics2] = parts.map(
          (part) => part.status === "fulfilled" ? part.value.raw?.data ?? part.value.raw : { error: part.reason.message }
        );
        emit({ project_id: pid, conversations: conversations2, agent: agent2, analytics: analytics2 });
        const failed = parts.find((part) => part.status === "rejected");
        if (failed) throw failed.reason;
      }
    }
  }
};

// src/commands/mcp.ts
var MCP_PROTOCOL_VERSION = "2025-06-18";
var MCP_SERVER_VERSION = "1.0.0";
var REMOTE_MCP_URL = "https://api.rogeriq.com/mcp";
var READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true
};
var WRITE_NON_IDEMPOTENT = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false
};
var WRITE_IDEMPOTENT = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true
};
var DESTRUCTIVE_IDEMPOTENT = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true
};
var mcpTools = [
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
        limit: { type: "number", default: 50 }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      for (const k of ["status", "priority", "channel", "contact_id", "q", "limit"]) {
        const v = args[k];
        if (v !== void 0 && v !== null) qs.set(k, String(v));
      }
      const res = await client.get(`/api/v1/projects/${pid}/conversations?${qs}`);
      return res.raw;
    }
  },
  {
    name: "get_conversation",
    description: "Fetch a single conversation with its recent messages.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/conversations/${args["id"]}`);
      return res.raw;
    }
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
        is_internal: { type: "boolean", default: false }
      },
      required: ["conversation_id", "content"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/messages`,
        { content: args["content"], is_internal: args["is_internal"] === true }
      );
      return res.raw;
    }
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
        subject: { type: "string" }
      },
      required: ["id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const { id, ...body } = args;
      const res = await client.patch(`/api/v1/projects/${pid}/conversations/${id}`, body);
      return res.raw;
    }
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
        limit: { type: "number", default: 50 }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      for (const k of ["q", "email", "external_id", "limit"]) {
        const v = args[k];
        if (v !== void 0 && v !== null) qs.set(k, String(v));
      }
      const res = await client.get(`/api/v1/projects/${pid}/contacts?${qs}`);
      return res.raw;
    }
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
        metadata: { type: "object" }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(`/api/v1/projects/${pid}/contacts`, args);
      return res.raw;
    }
  },
  {
    name: "search_knowledge_base",
    description: "Search the project's knowledge base for relevant articles.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { q: { type: "string" } },
      required: ["q"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/kb/search?q=${encodeURIComponent(String(args["q"]))}`);
      return res.raw;
    }
  },
  {
    name: "list_kb_articles",
    description: "List knowledge base articles.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/kb/articles`);
      return res.raw;
    }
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
        status: { type: "string", enum: ["draft", "published"] }
      },
      required: ["title", "content"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body = {
        title: args["title"],
        content: args["content"]
      };
      const category = args["category"] ?? args["category_id"];
      if (category !== void 0 && category !== null && String(category) !== "") {
        body["category"] = String(category);
      }
      if (args["status"] !== void 0) body["status"] = args["status"];
      if (args["is_public"] !== void 0) body["is_public"] = args["is_public"];
      const res = await client.post(`/api/v1/projects/${pid}/kb/articles`, body);
      return res.raw;
    }
  },
  {
    name: "agent_respond",
    description: "Ask the AI agent to draft and send a response on a conversation.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { conversation_id: { type: "string" } },
      required: ["conversation_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(`/api/v1/projects/${pid}/agent/respond`, args);
      return res.raw;
    }
  },
  {
    name: "list_drafts",
    description: "List pending AI-generated drafts for a conversation.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { conversation_id: { type: "string" } },
      required: ["conversation_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts`
      );
      return res.raw;
    }
  },
  {
    name: "generate_draft",
    description: "Generate a new AI reply draft for a conversation without sending it.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { conversation_id: { type: "string" } },
      required: ["conversation_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts/generate`
      );
      return res.raw;
    }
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
        edited_content: { type: "string", description: "Optional edited reply text to send instead" }
      },
      required: ["conversation_id", "draft_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body = {};
      if (args["edited_content"] !== void 0) body["edited_content"] = args["edited_content"];
      const res = await client.post(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts/${args["draft_id"]}/approve`,
        body
      );
      return res.raw;
    }
  },
  {
    name: "discard_draft",
    description: "Discard a pending AI draft on a conversation.",
    annotations: DESTRUCTIVE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        conversation_id: { type: "string" },
        draft_id: { type: "string" }
      },
      required: ["conversation_id", "draft_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(
        `/api/v1/projects/${pid}/conversations/${args["conversation_id"]}/drafts/${args["draft_id"]}/discard`
      );
      return res.raw;
    }
  },
  {
    name: "list_project_memory",
    description: "List project memory entries that guide the AI agent.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["active", "pending", "all"] }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      if (args["status"] !== void 0 && args["status"] !== null) {
        qs.set("status", String(args["status"]));
      }
      const suffix = qs.toString() ? `?${qs}` : "";
      const res = await client.get(`/api/v1/projects/${pid}/memory${suffix}`);
      return res.raw;
    }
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
        category: { type: "string" }
      },
      required: ["title", "content"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body = {
        title: args["title"],
        content: args["content"]
      };
      if (args["category"] !== void 0) body["category"] = args["category"];
      const res = await client.post(`/api/v1/projects/${pid}/memory`, body);
      return res.raw;
    }
  },
  {
    name: "get_customer_memory",
    description: "Retrieve customer memory (preferences, context, notes) for a contact.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: { contact_id: { type: "string" } },
      required: ["contact_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.get(
        `/api/v1/projects/${pid}/contacts/${args["contact_id"]}/memory`
      );
      return res.raw;
    }
  },
  {
    name: "list_approvals",
    description: "List pending or historical AI action approvals (refunds, credits, custom actions).",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["pending", "executed", "rejected", "all"] }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      if (args["status"] !== void 0 && args["status"] !== null) {
        qs.set("status", String(args["status"]));
      }
      const suffix = qs.toString() ? `?${qs}` : "";
      const res = await client.get(`/api/v1/projects/${pid}/approvals${suffix}`);
      return res.raw;
    }
  },
  {
    name: "approve_action",
    description: "Approve and execute a pending AI action.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { action_id: { type: "string" } },
      required: ["action_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(
        `/api/v1/projects/${pid}/approvals/${args["action_id"]}/approve`
      );
      return res.raw;
    }
  },
  {
    name: "reject_action",
    description: "Reject a pending AI action with an optional reason.",
    annotations: DESTRUCTIVE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        action_id: { type: "string" },
        reason: { type: "string" }
      },
      required: ["action_id"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body = {};
      if (args["reason"] !== void 0) body["reason"] = args["reason"];
      const res = await client.post(
        `/api/v1/projects/${pid}/approvals/${args["action_id"]}/reject`,
        body
      );
      return res.raw;
    }
  },
  {
    name: "get_analytics_overview",
    description: "Get project analytics overview metrics over the last N days.",
    annotations: READ_ONLY,
    inputSchema: {
      type: "object",
      properties: {
        days: { type: "number", default: 30, description: "Lookback window in days (default: 30)" }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const days = args["days"] !== void 0 && args["days"] !== null ? Number(args["days"]) : 30;
      const res = await client.get(
        `/api/v1/projects/${pid}/analytics/overview?days=${encodeURIComponent(String(days))}`
      );
      return res.raw;
    }
  },
  {
    name: "list_forms",
    description: "List public-facing intake forms for the current project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/forms`);
      return res.raw;
    }
  },
  {
    name: "list_beacons",
    description: "List floating help beacons for the current project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/beacons`);
      return res.raw;
    }
  },
  {
    name: "list_projects",
    description: "List projects in the current org.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const orgId = client.requireOrg();
      const res = await client.get(`/api/v1/orgs/${orgId}/projects`);
      return res.raw;
    }
  },
  {
    name: "create_project",
    description: "Create a new project in the current org.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        domain: { type: "string" }
      },
      required: ["name"]
    },
    async call(client, args) {
      const orgId = client.requireOrg();
      const res = await client.post(`/api/v1/orgs/${orgId}/projects`, args);
      return res.raw;
    }
  },
  {
    name: "get_widget_config",
    description: "Get the current chat widget configuration for the project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/widget/config`);
      return res.raw;
    }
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
        subtitle: { type: "string", description: "Widget header subtitle" }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const body = {};
      if (args["theme"] !== void 0) body["theme"] = args["theme"];
      const color = args["color"] ?? args["primary_color"];
      if (color !== void 0) body["color"] = color;
      if (args["position"] !== void 0) body["position"] = args["position"];
      const greeting = args["greeting"] ?? args["welcome_message"];
      if (greeting !== void 0) body["welcome_message"] = greeting;
      if (args["title"] !== void 0 || args["subtitle"] !== void 0) {
        const existingLabels = args["labels_json"] && typeof args["labels_json"] === "object" && !Array.isArray(args["labels_json"]) ? args["labels_json"] : {};
        const labels = { ...existingLabels };
        if (args["title"] !== void 0) labels["chatHeadingTitle"] = args["title"];
        if (args["subtitle"] !== void 0) labels["chatHeadingSublabel"] = args["subtitle"];
        body["labels_json"] = labels;
      } else if (args["labels_json"] !== void 0) {
        body["labels_json"] = args["labels_json"];
      }
      for (const passthrough of ["enabled", "show_branding", "show_kb_search", "locale", "mode"]) {
        if (args[passthrough] !== void 0) body[passthrough] = args[passthrough];
      }
      const res = await client.patch(`/api/v1/projects/${pid}/widget/config`, body);
      return res.raw;
    }
  },
  {
    name: "list_integrations",
    description: "List integrations (Slack, Shopify, Stripe, Linear, GitHub, Discord, Medusa) connected to the project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/integrations`);
      return res.raw;
    }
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
        status: { type: "string" }
      }
    },
    async call(client, args) {
      const pid = client.requireProject();
      const qs = new URLSearchParams();
      for (const k of ["q", "category", "status"]) {
        const v = args[k];
        if (v !== void 0 && v !== null) qs.set(k, String(v));
      }
      const res = await client.get(`/api/v1/projects/${pid}/integrations/catalog?${qs}`);
      return res.raw;
    }
  },
  {
    name: "get_integration_install_url",
    description: "Return a browser URL the user should open to install or reconnect an integration.",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { provider: { type: "string", description: "e.g. slack, github, shopify" } },
      required: ["provider"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(`/api/v1/projects/${pid}/integrations/${args["provider"]}/install-url`);
      return res.raw;
    }
  },
  {
    name: "disconnect_integration",
    description: "Disconnect an integration (status=disconnected, sidebar hidden).",
    annotations: DESTRUCTIVE_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: { provider: { type: "string" } },
      required: ["provider"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.del(`/api/v1/projects/${pid}/integrations/${args["provider"]}`);
      return res.raw;
    }
  },
  {
    name: "list_webhooks",
    description: "List outbound webhooks for the project.",
    annotations: READ_ONLY,
    inputSchema: { type: "object", properties: {} },
    async call(client) {
      const pid = client.requireProject();
      const res = await client.get(`/api/v1/projects/${pid}/webhooks`);
      return res.raw;
    }
  },
  {
    name: "create_webhook",
    description: "Subscribe a URL to webhook events. Events can use wildcards like conversation.*",
    annotations: WRITE_NON_IDEMPOTENT,
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string" },
        events: { type: "array", items: { type: "string" } }
      },
      required: ["url", "events"]
    },
    async call(client, args) {
      const pid = client.requireProject();
      const res = await client.post(`/api/v1/projects/${pid}/webhooks`, args);
      return res.raw;
    }
  }
];
function buildRemoteMcpConfig(opts = {}) {
  const headers = {
    Authorization: "Bearer YOUR_RIQ_API_KEY"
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
        ...Object.entries(headers).map(([name, value]) => `--header "${name}: ${value}"`)
      ].join(" "),
      mcpServers: {
        rogeriq: {
          type: "http",
          url: REMOTE_MCP_URL,
          headers
        }
      }
    },
    // Claude Desktop's config file only takes servers that run on the computer.
    claude_desktop: {
      steps: [
        "Open https://claude.ai/customize/connectors, or Customize > Connectors in the app.",
        `Press Add, then Add custom connector, and paste ${REMOTE_MCP_URL}.`,
        "Press Continue, Add and Connect, and sign in to RogerIQ. You need no API key.",
        "On a Team or Enterprise plan an owner adds it first, under Organization settings > Connectors."
      ]
    },
    cursor: {
      mcpServers: {
        rogeriq: {
          url: REMOTE_MCP_URL,
          headers
        }
      }
    },
    codex: {
      cli: `codex mcp add rogeriq --url ${REMOTE_MCP_URL}`,
      cli_with_key: `codex mcp add rogeriq --url ${REMOTE_MCP_URL} --bearer-token-env-var RIQ_API_KEY`
    }
  };
}
var mcp = {
  summary: "Run local stdio MCP server or print hosted remote MCP client config",
  subcommands: {
    _default: {
      summary: "Start MCP stdio server (pass --remote to print hosted Streamable HTTP config)",
      usage: "rogeriq mcp [--remote]",
      flags: [{ name: "remote", type: "boolean" }],
      async run({ flags }) {
        if (flags["remote"] === true) {
          const config2 = buildRemoteMcpConfig({
            projectId: flags["project"]
          });
          process.stdout.write(JSON.stringify(config2, null, 2) + "\n");
          return;
        }
        await runMcpServer();
      }
    },
    config: {
      summary: "Print how to connect Claude Code, Claude Desktop, Cursor and Codex to the hosted MCP server",
      usage: "rogeriq mcp config [--project <id>]",
      run({ flags }) {
        const config2 = buildRemoteMcpConfig({
          projectId: flags["project"]
        });
        process.stdout.write(JSON.stringify(config2, null, 2) + "\n");
      }
    },
    "list-tools": {
      summary: "Print the list of MCP tools with schemas and annotations",
      run() {
        const list = mcpTools.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: t.annotations
        }));
        process.stdout.write(JSON.stringify(list, null, 2) + "\n");
      }
    }
  }
};
function createMcpRequestHandler(client) {
  return async (req) => {
    switch (req.method) {
      case "initialize":
        return {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "rogeriq", version: MCP_SERVER_VERSION }
        };
      case "notifications/initialized":
        return void 0;
      case "tools/list":
        return {
          tools: mcpTools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: t.annotations
          }))
        };
      case "tools/call": {
        const name = req.params?.["name"] ?? "";
        const args = req.params?.["arguments"] ?? {};
        const tool = mcpTools.find((t) => t.name === name);
        if (!tool) {
          return {
            content: [{ type: "text", text: `Unknown tool: ${name}` }],
            isError: true
          };
        }
        if (!client) {
          return {
            content: [{ type: "text", text: "No API key. Set RIQ_API_KEY env var or run `rogeriq auth login`." }],
            isError: true
          };
        }
        try {
          const result = await tool.call(client, args);
          return {
            content: [{ type: "text", text: JSON.stringify(result, null, 2) }]
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          return {
            content: [{ type: "text", text: `Error: ${msg}` }],
            isError: true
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
async function processMcpLine(line, handle, writeResponse = respond) {
  let req;
  try {
    const parsed = JSON.parse(line);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      writeResponse({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid Request" }
      });
      return;
    }
    req = parsed;
  } catch {
    writeResponse({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" }
    });
    return;
  }
  try {
    const result = await handle(req);
    if (req.id !== void 0 && req.id !== null && result !== void 0) {
      writeResponse({ jsonrpc: "2.0", id: req.id, result });
    }
  } catch (e) {
    const err = e;
    if (req.id !== void 0 && req.id !== null) {
      writeResponse({
        jsonrpc: "2.0",
        id: req.id,
        error: { code: err.code ?? -32603, message: err.message ?? "Internal error" }
      });
    }
  }
}
async function runMcpServer() {
  let client;
  try {
    client = new ApiClient();
  } catch (e) {
    logInfo(`MCP: ApiClient init failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  process.stdin.setEncoding("utf8");
  let buffer = "";
  const handle = createMcpRequestHandler(client);
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      void processMcpLine(line, handle);
    }
  });
  process.stdin.on("end", () => process.exit(0));
  await new Promise(() => {
  });
}
function respond(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}
function rpcError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

// src/commands/index.ts
var commands = {
  auth,
  config,
  orgs,
  projects,
  keys,
  conversations,
  messages,
  contacts,
  agent,
  drafts,
  memory,
  approvals,
  kb,
  widget,
  integrations,
  forms,
  beacons,
  webhooks,
  analytics,
  status,
  mcp
};

// src/index.ts
var GLOBAL_FLAGS = [
  { name: "json", type: "boolean" },
  { name: "quiet", alias: "q", type: "boolean" },
  { name: "help", alias: "h", type: "boolean" },
  { name: "version", alias: "v", type: "boolean" },
  { name: "project", type: "string" }
];
var VERSION = "1.0.0";
var GLOBAL_VALUE_FLAGS = /* @__PURE__ */ new Set(["--project"]);
function findFirstPositionalIndex(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === "--") return -1;
    if (GLOBAL_VALUE_FLAGS.has(tok)) {
      i += 1;
      continue;
    }
    if (tok.startsWith("-")) continue;
    return i;
  }
  return -1;
}
async function main() {
  const argv = process.argv.slice(2);
  const groupIdx = findFirstPositionalIndex(argv);
  const leadingTokens = groupIdx >= 0 ? argv.slice(0, groupIdx) : argv;
  const topParsed = parseArgs(leadingTokens, GLOBAL_FLAGS);
  setOutputOpts({
    json: flagBool(topParsed.flags, "json"),
    quiet: flagBool(topParsed.flags, "quiet")
  });
  if (flagBool(topParsed.flags, "version") && groupIdx < 0) {
    process.stdout.write(`rogeriq ${VERSION}
`);
    return;
  }
  if (groupIdx < 0) {
    printRootHelp();
    return;
  }
  const groupName = argv[groupIdx];
  const afterGroup = argv.slice(groupIdx + 1);
  const group = commands[groupName];
  if (!group) {
    process.stderr.write(`Unknown command: ${groupName}
`);
    printRootHelp();
    process.exit(1);
  }
  const subIdx = findFirstPositionalIndex(afterGroup);
  const candidateSub = subIdx >= 0 ? afterGroup[subIdx] : void 0;
  const matchedSub = candidateSub && candidateSub !== "_default" && group.subcommands[candidateSub] ? candidateSub : void 0;
  const cmd = (matchedSub ? group.subcommands[matchedSub] : void 0) || group.subcommands["_default"];
  if (!cmd) {
    const wantsHelp = flagBool(topParsed.flags, "help") || afterGroup.includes("--help") || afterGroup.includes("-h");
    printGroupHelp(groupName, group);
    if (!wantsHelp) process.exit(1);
    return;
  }
  const cmdArgsRaw = matchedSub ? [...afterGroup.slice(0, subIdx), ...afterGroup.slice(subIdx + 1)] : afterGroup;
  const cmdParsed = parseArgs(cmdArgsRaw, [...GLOBAL_FLAGS, ...cmd.flags ?? []]);
  const project = flagString(cmdParsed.flags, "project") ?? flagString(topParsed.flags, "project");
  if (project) cmdParsed.flags["project"] = project;
  if (flagBool(topParsed.flags, "help")) cmdParsed.flags["help"] = true;
  if (flagBool(topParsed.flags, "json")) cmdParsed.flags["json"] = true;
  if (flagBool(topParsed.flags, "quiet")) cmdParsed.flags["quiet"] = true;
  setOutputOpts({
    json: flagBool(cmdParsed.flags, "json"),
    quiet: flagBool(cmdParsed.flags, "quiet")
  });
  if (flagBool(cmdParsed.flags, "help")) {
    printCommandHelp(groupName, matchedSub ?? "", cmd);
    return;
  }
  await cmd.run(cmdParsed);
}
function printRootHelp() {
  const lines = [
    `rogeriq ${VERSION} \u2014 RogerIQ CLI`,
    "",
    "Usage:",
    "  rogeriq <command> <subcommand> [options]",
    "",
    "Commands:"
  ];
  for (const [name, group] of Object.entries(commands)) {
    lines.push(`  ${name.padEnd(16)} ${group.summary}`);
  }
  lines.push(
    "",
    "Global flags:",
    "  --json           Machine-readable JSON output (auto-enabled when piped)",
    "  --quiet, -q      Print only IDs",
    "  --project <id>   Override project ID for this command",
    "  --help, -h       Show help",
    "  --version, -v    Show version",
    "",
    "Auth:",
    "  rogeriq auth login --api-key riq_xxx",
    "  RIQ_API_KEY=riq_xxx rogeriq conversations list",
    "",
    "AI agents: see AGENTS.md, run `rogeriq mcp` (stdio), or `rogeriq mcp --remote` (hosted HTTP)."
  );
  process.stdout.write(lines.join("\n") + "\n");
}
function printGroupHelp(name, group) {
  const lines = [`rogeriq ${name} \u2014 ${group.summary}`, "", "Subcommands:"];
  for (const [subName, cmd] of Object.entries(group.subcommands)) {
    if (subName === "_default") continue;
    lines.push(`  ${subName.padEnd(16)} ${cmd.summary ?? ""}`);
  }
  process.stdout.write(lines.join("\n") + "\n");
}
function printCommandHelp(group, sub, cmd) {
  const heading = sub ? `rogeriq ${group} ${sub}` : `rogeriq ${group}`;
  const lines = [`${heading} \u2014 ${cmd.summary ?? ""}`];
  if (cmd.usage) lines.push("", `Usage: ${cmd.usage}`);
  if (cmd.flags?.length) {
    lines.push("", "Flags:");
    for (const f of cmd.flags) {
      lines.push(`  --${f.name}${f.alias ? `, -${f.alias}` : ""}  (${f.type ?? "boolean"})`);
    }
  }
  if (cmd.examples?.length) {
    lines.push("", "Examples:");
    for (const ex of cmd.examples) lines.push(`  ${ex}`);
  }
  process.stdout.write(lines.join("\n") + "\n");
}
main().catch((e) => {
  const error = e instanceof Error ? e : new Error(String(e));
  logError(error);
  process.exit(error instanceof CliError ? error.exitCode : 1);
});
