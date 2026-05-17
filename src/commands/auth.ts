import { CliError } from "../lib/errors.js";
import { loadConfig, saveConfig, clearConfig, configPath } from "../lib/config.js";
import { ApiClient } from "../lib/api-client.js";
import { runDeviceFlow } from "../lib/device-auth.js";
import { emit, logInfo } from "../lib/output.js";
import type { CommandGroup } from "./index.js";

const DEFAULT_API_BASE = "https://api.rogeriq.com";

export const auth: CommandGroup = {
  summary: "Manage CLI authentication",
  subcommands: {
    login: {
      summary: "Browser-based login (or pass --api-key for CI / scripting)",
      usage: "rogeriq auth login [--api-key riq_xxx] [--no-browser] [--api-base https://api.rogeriq.com]",
      flags: [
        { name: "api-key", type: "string" },
        { name: "api-base", type: "string" },
        { name: "no-browser", type: "boolean" },
        { name: "client-name", type: "string" },
      ],
      async run({ flags }) {
        const apiBase = (flags["api-base"] as string | undefined)
          ?? loadConfig().apiBase
          ?? DEFAULT_API_BASE;
        const apiKey = flags["api-key"] as string | undefined;

        if (apiKey) {
          await loginWithApiKey({ apiKey, apiBase });
          return;
        }

        await loginWithBrowser({
          apiBase,
          noBrowser: flags["no-browser"] === true,
          clientName: flags["client-name"] as string | undefined,
        });
      },
    },

    logout: {
      summary: "Clear stored API key",
      run() {
        clearConfig();
        logInfo(`Cleared ${configPath()}.`);
        emit({ ok: true });
      },
    },

    whoami: {
      summary: "Show current API key + default org/project",
      async run() {
        const cfg = loadConfig();
        if (!cfg.apiKey) {
          throw new CliError(
            "Not logged in. Run `rogeriq auth login`.",
            "NOT_LOGGED_IN",
            3,
          );
        }
        const client = new ApiClient();
        const orgsRes = await client.get<unknown>("/api/orgs");
        const list = ((orgsRes.raw as { data?: Array<{ id: string; name: string }> })?.data) ?? [];
        emit({
          api_key_prefix: cfg.apiKey.slice(0, 12) + "...",
          api_base: cfg.apiBase,
          org_id: cfg.orgId ?? null,
          project_id: cfg.projectId ?? null,
          orgs: list,
        });
      },
    },
  },
};

async function loginWithApiKey({ apiKey, apiBase }: { apiKey: string; apiBase: string }): Promise<void> {
  if (!apiKey.startsWith("riq_")) {
    throw new CliError("API key must start with riq_", "INVALID_API_KEY", 1);
  }
  saveConfig({ apiKey, apiBase });

  // Verify by listing orgs; capture the first as default.
  const client = new ApiClient();
  const me = await client.get<unknown>("/api/orgs");
  const list = ((me.raw as { data?: Array<{ id: string }> })?.data) ?? [];
  if (list[0]?.id) saveConfig({ orgId: list[0].id });

  logInfo(`Saved API key to ${configPath()}.`);
  emit({ ok: true, org_id: list[0]?.id ?? null });
}

async function loginWithBrowser(opts: {
  apiBase: string;
  noBrowser: boolean;
  clientName?: string;
}): Promise<void> {
  const result = await runDeviceFlow({
    apiBase: opts.apiBase,
    noBrowser: opts.noBrowser,
    clientName: opts.clientName,
    onPrompt: ({ userCode, verificationUri, verificationUriComplete }) => {
      const sep = "─".repeat(40);
      process.stderr.write(`\n${sep}\n`);
      process.stderr.write(`  Open this URL in your browser:\n`);
      process.stderr.write(`    ${verificationUriComplete}\n\n`);
      process.stderr.write(`  Or visit ${verificationUri}\n`);
      process.stderr.write(`  and enter code:  ${userCode}\n`);
      process.stderr.write(`${sep}\n\n`);
      if (opts.noBrowser) {
        process.stderr.write("  (Skipping browser open: --no-browser)\n\n");
      } else {
        process.stderr.write("  Opening browser…\n\n");
      }
    },
    onPoll: (attempt) => {
      if (attempt === 1) process.stderr.write("Waiting for authorization…\n");
    },
  });

  saveConfig({
    apiKey: result.apiKey,
    apiBase: opts.apiBase,
    orgId: result.orgId,
  });

  logInfo(`\nAuthorized. Saved API key to ${configPath()}.`);
  emit({
    ok: true,
    org_id: result.orgId ?? null,
    scopes: result.scopes ?? null,
    api_key_prefix: result.apiKey.slice(0, 12) + "...",
  });
}
