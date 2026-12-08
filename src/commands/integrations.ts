import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const integrations: CommandGroup = {
  summary: "Manage third-party integrations (Slack, Shopify, Stripe, Linear, GitHub, Discord)",
  subcommands: {
    list: {
      summary: "List integrations installed on the current project",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/integrations`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    catalog: {
      summary: "Browse the full integration catalog (installed + available)",
      flags: [
        { name: "q", type: "string" },
        { name: "category", type: "string" },
        { name: "status", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["q"]) qs.set("q", flags["q"] as string);
        if (flags["category"]) qs.set("category", flags["category"] as string);
        if (flags["status"]) qs.set("status", flags["status"] as string);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/integrations/catalog${suffix}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get catalog entry + install state for one provider",
      usage: "rogeriq integrations get <provider>",
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations get <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/integrations/catalog/${provider}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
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
        { name: "publishable-key", type: "string" },
      ],
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations connect <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();

        const hasConfigFlags = Boolean(
          flags["config"] !== undefined ||
            flags["url"] ||
            flags["email"] ||
            flags["token"] ||
            flags["api-key"] ||
            flags["secret-key"] ||
            flags["publishable-key"],
        );

        if (!hasConfigFlags) {
          const res = await client.post<unknown>(`/api/v1/projects/${pid}/integrations/${provider}/install-url`);
          emit((res.raw as { data?: unknown })?.data ?? res.raw);
          return;
        }

        let payload: Record<string, unknown> = {};
        if (flags["config"] !== undefined) {
          try {
            const parsed = JSON.parse(String(flags["config"]));
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("not object");
            }
            payload = parsed as Record<string, unknown>;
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

        const res = await client.post<unknown>(`/api/v1/projects/${pid}/integrations/${provider}/connect`, payload);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    "install-url": {
      summary: "Get the browser OAuth install URL for a provider",
      usage: "rogeriq integrations install-url <provider>",
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations install-url <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/integrations/${provider}/install-url`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    lifecycle: {
      summary: "Update integration lifecycle (status, display name, sidebar, settings)",
      usage: "rogeriq integrations lifecycle <provider> [--status active|paused] [--display-name ...] [--sidebar true|false] [--settings '{...}']",
      flags: [
        { name: "status", type: "string" },
        { name: "display-name", type: "string" },
        { name: "sidebar", type: "string" },
        { name: "settings", type: "string" },
      ],
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations lifecycle <provider>", "BAD_USAGE", 1);
        const body: Record<string, unknown> = {};
        if (flags["status"]) body["status"] = flags["status"];
        if (flags["display-name"]) body["display_name"] = flags["display-name"];
        if (flags["sidebar"]) body["sidebar_enabled"] = flags["sidebar"] === "true";
        if (flags["settings"]) {
          try { body["settings"] = JSON.parse(flags["settings"] as string); }
          catch { throw new CliError("--settings must be valid JSON", "BAD_JSON", 1); }
        }
        if (Object.keys(body).length === 0) throw new CliError("No lifecycle changes provided", "NO_UPDATES", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/integrations/${provider}/lifecycle`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    disconnect: {
      summary: "Disconnect an integration",
      usage: "rogeriq integrations disconnect <provider>",
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations disconnect <provider>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        await client.del<unknown>(`/api/v1/projects/${pid}/integrations/${provider}`);
        emit({ ok: true, disconnected: provider });
      },
    },
  },
};
