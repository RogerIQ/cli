import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const memory: CommandGroup = {
  summary: "Manage project memory entries and customer memory notes",
  subcommands: {
    list: {
      summary: "List project memory entries",
      usage: "rogeriq memory list [--status active|pending|all]",
      flags: [{ name: "status", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["status"]) qs.set("status", String(flags["status"]));
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/memory${suffix}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    add: {
      summary: "Add a project memory entry",
      usage: "rogeriq memory add --title '...' --content '...' [--category ...]",
      flags: [
        { name: "title", type: "string" },
        { name: "content", type: "string" },
        { name: "category", type: "string" },
      ],
      async run({ flags }) {
        const title = flags["title"] as string | undefined;
        const content = flags["content"] as string | undefined;
        if (!title) throw new CliError("--title is required", "MISSING_TITLE", 1);
        if (!content) throw new CliError("--content is required", "MISSING_CONTENT", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = { title, content };
        if (flags["category"]) body["category"] = flags["category"];
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/memory`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    delete: {
      summary: "Delete a project memory entry",
      usage: "rogeriq memory delete <memory-id>",
      async run({ positional, flags }) {
        const [memoryId] = positional;
        if (!memoryId) throw new CliError("Usage: rogeriq memory delete <memory-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        await client.del<unknown>(`/api/v1/projects/${pid}/memory/${memoryId}`);
        emit({ ok: true, deleted: memoryId });
      },
    },
    customer: {
      summary: "Get customer memory for a contact",
      usage: "rogeriq memory customer <contact-id>",
      async run({ positional, flags }) {
        const [contactId] = positional;
        if (!contactId) throw new CliError("Usage: rogeriq memory customer <contact-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/contacts/${contactId}/memory`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    "add-note": {
      summary: "Add a manual note to a contact's customer memory",
      usage: "rogeriq memory add-note <contact-id> --note '...'",
      flags: [{ name: "note", type: "string" }],
      async run({ positional, flags }) {
        const [contactId] = positional;
        const note = flags["note"] as string | undefined;
        if (!contactId || !note) {
          throw new CliError("Usage: rogeriq memory add-note <contact-id> --note '...'", "BAD_USAGE", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(
          `/api/v1/projects/${pid}/contacts/${contactId}/memory/notes`,
          { note },
        );
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
