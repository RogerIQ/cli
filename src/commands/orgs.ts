import { ApiClient } from "../lib/api-client.js";
import { saveConfig } from "../lib/config.js";
import { emit, logInfo } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const orgs: CommandGroup = {
  summary: "Manage organizations",
  subcommands: {
    list: {
      summary: "List organizations you belong to",
      async run() {
        const client = new ApiClient();
        const res = await client.get<unknown>("/api/orgs");
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Show one organization with members",
      usage: "rogeriq orgs get <org-id>",
      async run({ positional }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq orgs get <org-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const res = await client.get<unknown>(`/api/orgs/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create a new organization",
      usage: "rogeriq orgs create <name>",
      async run({ positional }) {
        const [name] = positional;
        if (!name) throw new CliError("Usage: rogeriq orgs create <name>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const res = await client.post<unknown>("/api/orgs", { name });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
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
      },
    },
    members: {
      summary: "List members of an org",
      usage: "rogeriq orgs members [--org <id>]",
      flags: [{ name: "org", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        const res = await client.get<unknown>(`/api/orgs/${orgId}/members`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
