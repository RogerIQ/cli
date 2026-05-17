import { readFileSync } from "node:fs";
import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const forms: CommandGroup = {
  summary: "Manage public-facing intake forms",
  subcommands: {
    list: {
      summary: "List forms",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/forms`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get one form",
      usage: "rogeriq forms get <form-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/forms/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create a form (pass schema as JSON or file)",
      usage: "rogeriq forms create --name 'Contact us' --schema-file form.json",
      flags: [
        { name: "name", type: "string" },
        { name: "schema", type: "string" },
        { name: "schema-file", type: "string" },
      ],
      async run({ flags }) {
        const name = flags["name"] as string | undefined;
        if (!name) throw new CliError("--name required", "MISSING_NAME", 1);
        let schema: unknown;
        if (flags["schema-file"]) schema = JSON.parse(readFileSync(flags["schema-file"] as string, "utf8"));
        else if (flags["schema"]) schema = JSON.parse(flags["schema"] as string);
        else throw new CliError("--schema or --schema-file required", "MISSING_SCHEMA", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/forms`, { name, schema });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update a form",
      usage: "rogeriq forms update <id> [--name ...] [--schema-file ...]",
      flags: [
        { name: "name", type: "string" },
        { name: "schema", type: "string" },
        { name: "schema-file", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms update <id>", "BAD_USAGE", 1);
        const body: Record<string, unknown> = {};
        if (flags["name"]) body["name"] = flags["name"];
        if (flags["schema-file"]) body["schema"] = JSON.parse(readFileSync(flags["schema-file"] as string, "utf8"));
        else if (flags["schema"]) body["schema"] = JSON.parse(flags["schema"] as string);
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/forms/${id}`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    archive: {
      summary: "Archive a form",
      usage: "rogeriq forms archive <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms archive <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/forms/${id}/archive`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    submissions: {
      summary: "List submissions for a form",
      usage: "rogeriq forms submissions <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms submissions <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/forms/${id}/submissions`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
