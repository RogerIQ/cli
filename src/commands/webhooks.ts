import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const webhooks: CommandGroup = {
  summary: "Manage outbound webhooks (event subscriptions)",
  subcommands: {
    list: {
      summary: "List webhooks",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/webhooks`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get one webhook",
      usage: "rogeriq webhooks get <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/webhooks/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create a webhook subscription",
      usage: "rogeriq webhooks create --url https://example.com/hook --events conversation.*,message.created",
      flags: [
        { name: "url", type: "string" },
        { name: "events", type: "string" },
      ],
      async run({ flags }) {
        const url = flags["url"] as string | undefined;
        const events = flags["events"] as string | undefined;
        if (!url || !events) throw new CliError("--url and --events required", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/webhooks`, {
          url,
          events: events.split(",").map((e) => e.trim()),
        });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update a webhook (url, events, or status)",
      usage: "rogeriq webhooks update <id> [--url ...] [--events ...] [--status active|disabled]",
      flags: [
        { name: "url", type: "string" },
        { name: "events", type: "string" },
        { name: "status", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks update <id>", "BAD_USAGE", 1);
        const body: Record<string, unknown> = {};
        if (flags["url"]) body["url"] = flags["url"];
        if (flags["events"]) body["events"] = (flags["events"] as string).split(",").map((e) => e.trim());
        if (flags["status"]) body["status"] = flags["status"];
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/webhooks/${id}`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    delete: {
      summary: "Delete a webhook",
      usage: "rogeriq webhooks delete <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks delete <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        await client.del<unknown>(`/api/v1/projects/${pid}/webhooks/${id}`);
        emit({ ok: true, deleted: id });
      },
    },
    test: {
      summary: "Fire a sample webhook.test event",
      usage: "rogeriq webhooks test <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks test <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/webhooks/${id}/test`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    deliveries: {
      summary: "List recent deliveries (last 50)",
      usage: "rogeriq webhooks deliveries <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks deliveries <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/webhooks/${id}/deliveries`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    "rotate-secret": {
      summary: "Rotate the HMAC signing secret",
      usage: "rogeriq webhooks rotate-secret <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq webhooks rotate-secret <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/webhooks/${id}/rotate-secret`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
