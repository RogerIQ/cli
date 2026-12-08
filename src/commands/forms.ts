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
      summary: "Create a form (pass fields as JSON or file)",
      usage: "rogeriq forms create --name 'Contact us' --fields '[...]' | --fields-file fields.json",
      flags: [
        { name: "name", type: "string" },
        { name: "fields", type: "string" },
        { name: "fields-file", type: "string" },
        { name: "schema", type: "string" },
        { name: "schema-file", type: "string" },
      ],
      async run({ flags }) {
        const name = flags["name"] as string | undefined;
        if (!name) throw new CliError("--name required", "MISSING_NAME", 1);
        const fileFlag = (flags["fields-file"] ?? flags["schema-file"]) as string | undefined;
        const rawFlag = (flags["fields"] ?? flags["schema"]) as string | undefined;
        let fields: unknown;
        if (fileFlag) {
          try {
            fields = JSON.parse(readFileSync(fileFlag, "utf8"));
          } catch {
            throw new CliError("--fields-file must contain valid JSON", "BAD_JSON", 1);
          }
        } else if (rawFlag !== undefined) {
          try {
            fields = JSON.parse(rawFlag);
          } catch {
            throw new CliError("--fields must be valid JSON", "BAD_JSON", 1);
          }
        } else {
          throw new CliError("--fields or --fields-file required", "MISSING_FIELDS", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/forms`, { name, fields });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update a form",
      usage: "rogeriq forms update <id> [--name ...] [--fields '[...]'] [--fields-file fields.json]",
      flags: [
        { name: "name", type: "string" },
        { name: "fields", type: "string" },
        { name: "fields-file", type: "string" },
        { name: "schema", type: "string" },
        { name: "schema-file", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq forms update <id>", "BAD_USAGE", 1);
        const body: Record<string, unknown> = {};
        if (flags["name"]) body["name"] = flags["name"];
        const fileFlag = (flags["fields-file"] ?? flags["schema-file"]) as string | undefined;
        const rawFlag = (flags["fields"] ?? flags["schema"]) as string | undefined;
        if (fileFlag) {
          try {
            body["fields"] = JSON.parse(readFileSync(fileFlag, "utf8"));
          } catch {
            throw new CliError("--fields-file must contain valid JSON", "BAD_JSON", 1);
          }
        } else if (rawFlag !== undefined) {
          try {
            body["fields"] = JSON.parse(rawFlag);
          } catch {
            throw new CliError("--fields must be valid JSON", "BAD_JSON", 1);
          }
        }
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
