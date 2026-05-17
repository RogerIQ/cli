import { ApiClient } from "../lib/api-client.js";
import { saveConfig } from "../lib/config.js";
import { emit, logInfo } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const projects: CommandGroup = {
  summary: "Manage projects (a project is the unit of data isolation)",
  subcommands: {
    list: {
      summary: "List projects in current org",
      flags: [{ name: "org", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        const res = await client.get<unknown>(`/api/v1/orgs/${orgId}/projects`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get one project",
      usage: "rogeriq projects get <project-id>",
      flags: [{ name: "org", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects get <project-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        const res = await client.get<unknown>(`/api/v1/orgs/${orgId}/projects/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create a new project",
      usage: "rogeriq projects create <name> [--slug ...] [--domain ...]",
      flags: [
        { name: "org", type: "string" },
        { name: "slug", type: "string" },
        { name: "domain", type: "string" },
      ],
      async run({ positional, flags }) {
        const [name] = positional;
        if (!name) throw new CliError("Usage: rogeriq projects create <name>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        const body: Record<string, unknown> = { name };
        if (flags["slug"]) body["slug"] = flags["slug"];
        if (flags["domain"]) body["domain"] = flags["domain"];
        const res = await client.post<unknown>(`/api/v1/orgs/${orgId}/projects`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update a project",
      usage: "rogeriq projects update <project-id> [--name ...] [--domain ...] [--agent-mode autopilot|copilot|assist] [--ai-model ...]",
      flags: [
        { name: "org", type: "string" },
        { name: "name", type: "string" },
        { name: "domain", type: "string" },
        { name: "agent-mode", type: "string" },
        { name: "ai-model", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects update <project-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        const body: Record<string, unknown> = {};
        if (flags["name"]) body["name"] = flags["name"];
        if (flags["domain"]) body["domain"] = flags["domain"];
        if (flags["agent-mode"]) body["agent_mode"] = flags["agent-mode"];
        if (flags["ai-model"]) body["ai_model"] = flags["ai-model"];
        if (Object.keys(body).length === 0) {
          throw new CliError("Provide at least one --name/--domain/--agent-mode/--ai-model", "NO_UPDATES", 1);
        }
        const res = await client.patch<unknown>(`/api/v1/orgs/${orgId}/projects/${id}`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    delete: {
      summary: "Delete a project (owner only)",
      usage: "rogeriq projects delete <project-id>",
      flags: [{ name: "org", type: "string" }],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects delete <project-id>", "BAD_USAGE", 1);
        const client = new ApiClient();
        const orgId = (flags["org"] as string | undefined) ?? client.requireOrg();
        await client.del<unknown>(`/api/v1/orgs/${orgId}/projects/${id}`);
        emit({ ok: true, deleted: id });
      },
    },
    use: {
      summary: "Set default project for future commands",
      usage: "rogeriq projects use <project-id>",
      async run({ positional }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq projects use <project-id>", "BAD_USAGE", 1);
        saveConfig({ projectId: id });
        logInfo(`Default project set to ${id}`);
        emit({ ok: true, project_id: id });
      },
    },
  },
};
