import { loadConfig, saveConfig, configPath } from "../lib/config.js";
import { emit, logInfo } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

const KEYS = ["apiKey", "apiBase", "orgId", "projectId"] as const;
type ConfigKey = (typeof KEYS)[number];

export const config: CommandGroup = {
  summary: "View / set CLI config (~/.rogeriq/config.json)",
  subcommands: {
    get: {
      summary: "Print current config (apiKey redacted)",
      run() {
        const cfg = loadConfig();
        emit({
          ...cfg,
          apiKey: cfg.apiKey ? cfg.apiKey.slice(0, 12) + "..." : null,
          path: configPath(),
        });
      },
    },
    set: {
      summary: "Set a config key (apiKey | apiBase | orgId | projectId)",
      usage: "rogeriq config set <key> <value>",
      async run({ positional }) {
        const [key, value] = positional;
        if (!key || !value) throw new CliError("Usage: rogeriq config set <key> <value>", "BAD_USAGE", 1);
        if (!KEYS.includes(key as ConfigKey)) {
          throw new CliError(`Unknown key. One of: ${KEYS.join(", ")}`, "BAD_KEY", 1);
        }
        saveConfig({ [key]: value } as Partial<Record<ConfigKey, string>>);
        logInfo(`Saved ${key}.`);
        emit({ ok: true });
      },
    },
    path: {
      summary: "Print config file path",
      run() {
        process.stdout.write(configPath() + "\n");
      },
    },
  },
};
