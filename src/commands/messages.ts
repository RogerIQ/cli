import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const messages: CommandGroup = {
  summary: "List / send messages on a conversation",
  subcommands: {
    list: {
      summary: "List messages for a conversation",
      usage: "rogeriq messages list <conversation-id> [--limit 100] [--cursor ...]",
      flags: [
        { name: "limit", type: "string" },
        { name: "cursor", type: "string" },
      ],
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq messages list <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["limit"]) qs.set("limit", flags["limit"] as string);
        if (flags["cursor"]) qs.set("cursor", flags["cursor"] as string);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/conversations/${conv}/messages${suffix}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    send: {
      summary: "Send a message on a conversation",
      usage: "rogeriq messages send <conversation-id> <content> [--internal] [--sender-type system|agent]",
      flags: [
        { name: "internal", type: "boolean" },
        { name: "sender-type", type: "string" },
      ],
      async run({ positional, flags }) {
        const [conv, ...rest] = positional;
        const content = rest.join(" ");
        if (!conv || !content) throw new CliError("Usage: rogeriq messages send <conversation-id> <content>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {
          content,
          is_internal: flags["internal"] === true,
        };
        if (flags["sender-type"]) body["sender_type"] = flags["sender-type"];
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/conversations/${conv}/messages`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
