import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const beacons: CommandGroup = {
  summary: "Manage floating help beacons",
  subcommands: {
    list: {
      summary: "List beacons",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/beacons`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get one beacon",
      usage: "rogeriq beacons get <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq beacons get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/beacons/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create a beacon (provide config JSON)",
      usage: "rogeriq beacons create --name '...' --config '{...}'",
      flags: [
        { name: "name", type: "string" },
        { name: "config", type: "string" },
      ],
      async run({ flags }) {
        const name = flags["name"] as string | undefined;
        const cfgStr = flags["config"] as string | undefined;
        if (!name) throw new CliError("--name required", "MISSING_NAME", 1);
        const body: Record<string, unknown> = { name };
        if (cfgStr) {
          try { Object.assign(body, JSON.parse(cfgStr)); }
          catch { throw new CliError("--config must be valid JSON", "BAD_JSON", 1); }
        }
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/beacons`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update a beacon",
      usage: "rogeriq beacons update <id> --config '{...}'",
      flags: [{ name: "config", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        const cfgStr = flags["config"] as string | undefined;
        if (!id || !cfgStr) throw new CliError("Usage: rogeriq beacons update <id> --config '{...}'", "BAD_USAGE", 1);
        let body: Record<string, unknown>;
        try { body = JSON.parse(cfgStr); }
        catch { throw new CliError("--config must be valid JSON", "BAD_JSON", 1); }
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/beacons/${id}`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    archive: {
      summary: "Archive a beacon",
      usage: "rogeriq beacons archive <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq beacons archive <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/beacons/${id}/archive`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
