import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const drafts: CommandGroup = {
  summary: "Manage AI-generated reply drafts on conversations",
  subcommands: {
    list: {
      summary: "List pending AI drafts for a conversation",
      usage: "rogeriq drafts list <conv-id>",
      async run({ positional, flags }) {
        const [convId] = positional;
        if (!convId) throw new CliError("Usage: rogeriq drafts list <conv-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/conversations/${convId}/drafts`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    generate: {
      summary: "Generate a new AI draft for a conversation",
      usage: "rogeriq drafts generate <conv-id>",
      async run({ positional, flags }) {
        const [convId] = positional;
        if (!convId) throw new CliError("Usage: rogeriq drafts generate <conv-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/conversations/${convId}/drafts/generate`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    approve: {
      summary: "Approve and send an AI draft",
      usage: "rogeriq drafts approve <conv-id> <draft-id> [--content '...']",
      flags: [
        { name: "content", type: "string" },
        { name: "edited-content", type: "string" },
      ],
      async run({ positional, flags }) {
        const [convId, draftId] = positional;
        if (!convId || !draftId) {
          throw new CliError("Usage: rogeriq drafts approve <conv-id> <draft-id>", "BAD_USAGE", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const editedContent = (flags["edited-content"] ?? flags["content"]) as string | undefined;
        const body: Record<string, unknown> = {};
        if (editedContent !== undefined) body["edited_content"] = editedContent;
        const res = await client.post<unknown>(
          `/api/v1/projects/${pid}/conversations/${convId}/drafts/${draftId}/approve`,
          body,
        );
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    discard: {
      summary: "Discard a pending AI draft",
      usage: "rogeriq drafts discard <conv-id> <draft-id>",
      async run({ positional, flags }) {
        const [convId, draftId] = positional;
        if (!convId || !draftId) {
          throw new CliError("Usage: rogeriq drafts discard <conv-id> <draft-id>", "BAD_USAGE", 1);
        }
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(
          `/api/v1/projects/${pid}/conversations/${convId}/drafts/${draftId}/discard`,
        );
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
