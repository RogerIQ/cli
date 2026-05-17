import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const agent: CommandGroup = {
  summary: "AI agent: status, config, respond, classify",
  subcommands: {
    status: {
      summary: "Show agent status (mode, model, recent activity)",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/agent/status`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    config: {
      summary: "Get or update agent config",
      usage: "rogeriq agent config [--mode autopilot|copilot|assist] [--model openai/gpt-4o]",
      flags: [
        { name: "mode", type: "string" },
        { name: "model", type: "string" },
        { name: "persona", type: "string" },
        { name: "tone", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {};
        if (flags["mode"]) body["agent_mode"] = flags["mode"];
        if (flags["model"]) body["ai_model"] = flags["model"];
        if (flags["persona"]) body["persona"] = flags["persona"];
        if (flags["tone"]) body["tone"] = flags["tone"];
        if (Object.keys(body).length === 0) {
          const res = await client.get<unknown>(`/api/v1/projects/${pid}/agent/config`);
          emit((res.raw as { data?: unknown })?.data ?? res.raw);
          return;
        }
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/agent/config`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    models: {
      summary: "List available LLM models",
      async run() {
        const client = new ApiClient();
        const res = await client.get<unknown>(`/api/projects/agent/models`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    respond: {
      summary: "Trigger AI to draft / send a response on a conversation",
      usage: "rogeriq agent respond <conversation-id>",
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq agent respond <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/agent/respond`, {
          conversation_id: conv,
        });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    classify: {
      summary: "Classify a conversation (intent, sentiment, priority)",
      usage: "rogeriq agent classify <conversation-id>",
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq agent classify <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/agent/classify`, {
          conversation_id: conv,
        });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    suggest: {
      summary: "Generate suggested replies for a conversation",
      usage: "rogeriq agent suggest <conversation-id>",
      async run({ positional, flags }) {
        const [conv] = positional;
        if (!conv) throw new CliError("Usage: rogeriq agent suggest <conversation-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/agent/suggest`, {
          conversation_id: conv,
        });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    "knowledge-map": {
      summary: "Show what the agent knows (knowledge map)",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/projects/${pid}/agent/knowledge-map`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
