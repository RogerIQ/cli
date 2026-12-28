import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

function buildQuery(params: Record<string, string | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : "";
}

const FOLDERS = ["waiting", "mine", "unassigned", "assigned", "open", "pending", "snoozed", "closed", "spam", "all", "chat", "needs_attention", "drafts"];
const SORTS = ["created_at", "updated_at", "subject", "status", "priority", "channel", "snoozed_until", "waiting_since", "waited"];

/** The API skips a name it doesn't know and answers with every conversation. */
function oneOf(flags: Record<string, unknown>, name: string, known: string[]): string | undefined {
  const value = flags[name] as string | undefined;
  if (value && !known.includes(value)) {
    throw new CliError(`Unknown --${name} "${value}". Use one of: ${known.join(", ")}`, "BAD_USAGE", 1);
  }
  return value;
}

export const conversations: CommandGroup = {
  summary: "Manage tickets / conversations",
  subcommands: {
    list: {
      summary: "List conversations (uses v1 public API)",
      usage: `rogeriq conversations list [--folder waiting] [--sort waited] [--order asc|desc] [--status open|snoozed|resolved|closed] [--priority ...] [--channel ...] [--q 'search'] [--limit 50] [--cursor ...]

--folder  ${FOLDERS.join(", ")}
--sort    ${SORTS.join(", ")}

Who has waited longest comes first with --folder waiting --sort waited.
--sort waiting_since puts the urgent ones before them. Both ignore --order.`,
      flags: [
        { name: "folder", type: "string" },
        { name: "sort", type: "string" },
        { name: "order", type: "string" },
        { name: "status", type: "string" },
        { name: "priority", type: "string" },
        { name: "channel", type: "string" },
        { name: "assigned-to", type: "string" },
        { name: "contact", type: "string" },
        { name: "q", type: "string" },
        { name: "limit", type: "string" },
        { name: "cursor", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = buildQuery({
          folder: oneOf(flags, "folder", FOLDERS),
          sort: oneOf(flags, "sort", SORTS),
          order: oneOf(flags, "order", ["asc", "desc"]),
          status: flags["status"] as string,
          priority: flags["priority"] as string,
          channel: flags["channel"] as string,
          assigned_to: flags["assigned-to"] as string,
          contact_id: flags["contact"] as string,
          q: flags["q"] as string,
          limit: flags["limit"] as string,
          cursor: flags["cursor"] as string,
        });
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/conversations${qs}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get one conversation (with recent messages)",
      usage: "rogeriq conversations get <conversation-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations get <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/conversations/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create a conversation",
      usage: "rogeriq conversations create [--subject ...] [--contact <id>] [--channel api]",
      flags: [
        { name: "subject", type: "string" },
        { name: "contact", type: "string" },
        { name: "channel", type: "string" },
        { name: "priority", type: "string" },
        { name: "tags", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {};
        if (flags["subject"]) body["subject"] = flags["subject"];
        if (flags["contact"]) body["contact_id"] = flags["contact"];
        if (flags["channel"]) body["channel"] = flags["channel"];
        if (flags["priority"]) body["priority"] = flags["priority"];
        if (flags["tags"]) body["tags"] = (flags["tags"] as string).split(",");
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/conversations`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update a conversation (subject/status/priority/assignee/tags)",
      usage: "rogeriq conversations update <id> [--status ...] [--priority ...] [--assigned-to <user-id>] [--tags a,b]",
      flags: [
        { name: "subject", type: "string" },
        { name: "status", type: "string" },
        { name: "priority", type: "string" },
        { name: "assigned-to", type: "string" },
        { name: "tags", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations update <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {};
        if (flags["subject"]) body["subject"] = flags["subject"];
        if (flags["status"]) body["status"] = flags["status"];
        if (flags["priority"]) body["priority"] = flags["priority"];
        if (flags["assigned-to"]) body["assigned_to"] = flags["assigned-to"];
        if (flags["tags"]) body["tags"] = (flags["tags"] as string).split(",");
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/conversations/${id}`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    reply: {
      summary: "Send a reply to a conversation",
      usage: "rogeriq conversations reply <id> <content> [--internal]",
      flags: [
        { name: "internal", type: "boolean" },
        { name: "sender-type", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id, ...rest] = positional;
        const content = rest.join(" ");
        if (!id || !content) throw new CliError("Usage: rogeriq conversations reply <id> <content>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {
          content,
          is_internal: flags["internal"] === true,
        };
        if (flags["sender-type"]) body["sender_type"] = flags["sender-type"];
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/conversations/${id}/messages`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    resolve: {
      summary: "Resolve a conversation",
      usage: "rogeriq conversations resolve <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations resolve <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/conversations/${id}`, { status: "resolved" });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    snooze: {
      summary: "Snooze a conversation",
      usage: "rogeriq conversations snooze <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq conversations snooze <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/conversations/${id}`, { status: "snoozed" });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    assign: {
      summary: "Assign conversation to a user",
      usage: "rogeriq conversations assign <id> <user-id>",
      async run({ positional, flags }) {
        const [id, userId] = positional;
        if (!id || !userId) throw new CliError("Usage: rogeriq conversations assign <id> <user-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/conversations/${id}`, { assigned_to: userId });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
