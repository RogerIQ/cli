import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface CliConfig {
  apiKey?: string;
  apiBase?: string;
  orgId?: string;
  projectId?: string;
  email?: string;
}

const CONFIG_PATH = join(homedir(), ".rogeriq", "config.json");
const DEFAULT_API_BASE = "https://api.rogeriq.com";

function readFile(): CliConfig {
  if (!existsSync(CONFIG_PATH)) return {};
  try {
    const raw = readFileSync(CONFIG_PATH, "utf8");
    return JSON.parse(raw) as CliConfig;
  } catch {
    return {};
  }
}

function writeFile(cfg: CliConfig): void {
  const dir = dirname(CONFIG_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  try { chmodSync(CONFIG_PATH, 0o600); } catch { /* windows */ }
}

export function loadConfig(): CliConfig {
  const file = readFile();
  // Env vars override file. Designed for CI/agent use.
  return {
    apiKey: process.env["RIQ_API_KEY"] || file.apiKey,
    apiBase: process.env["RIQ_API_BASE"] || file.apiBase || DEFAULT_API_BASE,
    orgId: process.env["RIQ_ORG_ID"] || file.orgId,
    projectId: process.env["RIQ_PROJECT_ID"] || file.projectId,
    email: file.email,
  };
}

export function saveConfig(updates: Partial<CliConfig>): CliConfig {
  const current = readFile();
  const merged = { ...current, ...updates };
  writeFile(merged);
  return merged;
}

export function clearConfig(): void {
  writeFile({});
}

export function configPath(): string {
  return CONFIG_PATH;
}
