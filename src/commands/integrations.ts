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
      summary: "Get the install URL for a provider (open in browser to complete OAuth)",
      usage: "rogeriq integrations connect <provider>",
      async run({ positional, flags }) {
        const [provider] = positional;
        if (!provider) throw new CliError("Usage: rogeriq integrations connect <provider>", "BAD_USAGE", 1);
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
