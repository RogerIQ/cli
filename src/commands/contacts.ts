import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const contacts: CommandGroup = {
  summary: "Manage contacts (people on the customer side)",
  subcommands: {
    list: {
      summary: "List contacts",
      usage: "rogeriq contacts list [--q 'search'] [--email ...] [--external-id ...] [--limit 50] [--cursor ...]",
      flags: [
        { name: "q", type: "string" },
        { name: "email", type: "string" },
        { name: "external-id", type: "string" },
        { name: "limit", type: "string" },
        { name: "cursor", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["q"]) qs.set("q", flags["q"] as string);
        if (flags["email"]) qs.set("email", flags["email"] as string);
        if (flags["external-id"]) qs.set("external_id", flags["external-id"] as string);
        if (flags["limit"]) qs.set("limit", flags["limit"] as string);
        if (flags["cursor"]) qs.set("cursor", flags["cursor"] as string);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/contacts${suffix}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get one contact (with conversation history)",
      usage: "rogeriq contacts get <contact-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq contacts get <contact-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/contacts/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    upsert: {
      summary: "Create or update a contact by email/external_id",
      usage: "rogeriq contacts upsert [--email ...] [--name ...] [--external-id ...] [--phone ...] [--company ...] [--metadata '{...}']",
      flags: [
        { name: "email", type: "string" },
        { name: "name", type: "string" },
        { name: "phone", type: "string" },
        { name: "company", type: "string" },
        { name: "job-title", type: "string" },
        { name: "external-id", type: "string" },
        { name: "metadata", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {};
        if (flags["email"]) body["email"] = flags["email"];
        if (flags["name"]) body["name"] = flags["name"];
        if (flags["phone"]) body["phone"] = flags["phone"];
        if (flags["company"]) body["company"] = flags["company"];
        if (flags["job-title"]) body["job_title"] = flags["job-title"];
        if (flags["external-id"]) body["external_id"] = flags["external-id"];
        if (flags["metadata"]) {
          try { body["metadata"] = JSON.parse(flags["metadata"] as string); }
          catch { throw new CliError("--metadata must be valid JSON", "BAD_JSON", 1); }
        }
        if (Object.keys(body).length === 0) throw new CliError("Provide at least one field", "NO_FIELDS", 1);
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/contacts`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update a contact",
      usage: "rogeriq contacts update <contact-id> [--name ...] [--email ...] etc",
      flags: [
        { name: "email", type: "string" },
        { name: "name", type: "string" },
        { name: "phone", type: "string" },
        { name: "company", type: "string" },
        { name: "job-title", type: "string" },
        { name: "external-id", type: "string" },
        { name: "metadata", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq contacts update <contact-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {};
        for (const [src, dst] of [
          ["email", "email"], ["name", "name"], ["phone", "phone"],
          ["company", "company"], ["job-title", "job_title"], ["external-id", "external_id"],
        ] as const) {
          if (flags[src]) body[dst] = flags[src];
        }
        if (flags["metadata"]) {
          try { body["metadata"] = JSON.parse(flags["metadata"] as string); }
          catch { throw new CliError("--metadata must be valid JSON", "BAD_JSON", 1); }
        }
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/contacts/${id}`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
