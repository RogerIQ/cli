/**
 * Output formatting. Two modes:
 *   - json: machine-readable (default when stdout is not a TTY OR --json flag set)
 *   - pretty: tables for humans
 *
 * Stdout = data. Stderr = logs / errors. Pipe-friendly.
 */

import type { CliError } from "./errors.js";

export interface OutputOpts {
  json?: boolean;
  quiet?: boolean;
}

let globalOpts: OutputOpts = {};

export function setOutputOpts(opts: OutputOpts): void {
  globalOpts = { ...opts };
}

export function getOutputOpts(): OutputOpts {
  return globalOpts;
}

function shouldJson(): boolean {
  if (globalOpts.json) return true;
  // Auto-JSON when piped (no TTY). Agents capture stdout cleanly.
  return !process.stdout.isTTY;
}

export function emit(value: unknown, opts: { idField?: string } = {}): void {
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
    printRecord(value as Record<string, unknown>);
  } else {
    process.stdout.write(String(value) + "\n");
  }
}

function printId(value: unknown, idField = "id"): void {
  if (value && typeof value === "object" && idField in (value as Record<string, unknown>)) {
    const id = (value as Record<string, unknown>)[idField];
    if (id !== undefined && id !== null) {
      process.stdout.write(String(id) + "\n");
    }
  }
}

function printTable(rows: unknown[]): void {
  if (rows.length === 0) {
    process.stderr.write("(no results)\n");
    return;
  }
  const keys = preferredKeys(rows);
  const widths = keys.map((k) =>
    Math.max(k.length, ...rows.map((r) => formatCell((r as Record<string, unknown>)[k]).length)),
  );
  const header = keys.map((k, i) => k.padEnd(widths[i]!)).join("  ");
  const sep = widths.map((w) => "─".repeat(w)).join("  ");
  process.stdout.write(header + "\n");
  process.stdout.write(sep + "\n");
  for (const row of rows) {
    const line = keys
      .map((k, i) => formatCell((row as Record<string, unknown>)[k]).padEnd(widths[i]!))
      .join("  ");
    process.stdout.write(line + "\n");
  }
}

function preferredKeys(rows: unknown[]): string[] {
  const first = rows.find((r) => r && typeof r === "object") as Record<string, unknown> | undefined;
  if (!first) return [];
  const all = Object.keys(first);
  // Promote common fields, drop verbose JSON blobs.
  const priority = ["id", "name", "email", "url", "status", "subject", "channel", "priority", "event", "events", "scopes", "key_prefix", "created_at"];
  const out: string[] = [];
  for (const k of priority) if (all.includes(k)) out.push(k);
  for (const k of all) {
    if (out.includes(k)) continue;
    const v = first[k];
    if (v === null) continue;
    if (typeof v === "object") continue; // skip nested
    out.push(k);
  }
  return out.slice(0, 8);
}

function printRecord(obj: Record<string, unknown>): void {
  const keys = Object.keys(obj);
  const w = Math.max(...keys.map((k) => k.length));
  for (const k of keys) {
    const v = obj[k];
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    process.stdout.write(`${k.padEnd(w)}  ${s}\n`);
  }
}

function formatCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.join(",");
  if (typeof v === "object") return "{…}";
  const s = String(v);
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}

export function logInfo(msg: string): void {
  if (globalOpts.quiet) return;
  process.stderr.write(msg + "\n");
}

export function logError(err: CliError | Error): void {
  if (shouldJson()) {
    const payload: Record<string, unknown> = {
      error: err.message,
      code: (err as CliError).code ?? "UNKNOWN",
    };
    const ce = err as CliError;
    if (ce.requestId) payload["request_id"] = ce.requestId;
    if (ce.statusCode) payload["status_code"] = ce.statusCode;
    if (ce.issues) payload["issues"] = ce.issues;
    process.stderr.write(JSON.stringify(payload) + "\n");
  } else {
    process.stderr.write(`error: ${err.message}\n`);
    const ce = err as CliError;
    if (ce.code) process.stderr.write(`  code: ${ce.code}\n`);
    if (ce.requestId) process.stderr.write(`  request_id: ${ce.requestId}\n`);
    if (ce.issues?.length) {
      for (const issue of ce.issues) {
        process.stderr.write(`  - ${issue.path}: ${issue.message}\n`);
      }
    }
  }
}
