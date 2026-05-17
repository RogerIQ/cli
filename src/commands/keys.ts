import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const keys: CommandGroup = {
  summary: "Manage API keys",
  subcommands: {
    list: {
      summary: "List API keys for current org",
      flags: [{ name: "org", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        const res = await client.get<unknown>(`/api/orgs/${orgId}/api-keys`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create an API key. Raw key returned ONCE — copy it now.",
      usage: "rogeriq keys create <name> [--scopes read,write,admin | --scopes kb:write,agent:read,...] [--expires-days 90]",
      flags: [
        { name: "org", type: "string" },
        { name: "scopes", type: "string" },
        { name: "expires-days", type: "string" },
      ],
      async run({ positional, flags }) {
        const [name] = positional;
        if (!name) throw new CliError("Usage: rogeriq keys create <name>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        const scopes = (flags["scopes"] as string | undefined)?.split(",").map((s) => s.trim()) ?? ["read", "write"];
        const body: Record<string, unknown> = { name, scopes };
        if (flags["expires-days"]) body["expires_in_days"] = Number(flags["expires-days"]);
        const res = await client.post<unknown>(`/api/orgs/${orgId}/api-keys`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    revoke: {
      summary: "Revoke an API key",
      usage: "rogeriq keys revoke <key-id>",
      flags: [{ name: "org", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq keys revoke <key-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        await client.del<unknown>(`/api/orgs/${orgId}/api-keys/${id}`);
        emit({ ok: true, revoked: id });
      },
    },
  },
};
