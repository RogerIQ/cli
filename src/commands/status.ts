import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import type { CommandGroup } from "./index.js";

export const status: CommandGroup = {
  summary: "One-shot dashboard: open conversations, AI stats, project health",
  subcommands: {
    _default: {
      summary: "Show project status overview",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const [counts, agent, overview] = await Promise.all([
          client.get<unknown>(`/api/projects/${pid}/conversations/count`).catch((e) => ({ raw: { error: e.message } })),
          client.get<unknown>(`/api/projects/${pid}/agent/status`).catch((e) => ({ raw: { error: e.message } })),
          client.get<unknown>(`/api/projects/${pid}/analytics/overview`).catch((e) => ({ raw: { error: e.message } })),
        ]);
        emit({
          project_id: pid,
          conversations: (counts.raw as { data?: unknown })?.data ?? counts.raw,
          agent: (agent.raw as { data?: unknown })?.data ?? agent.raw,
          analytics: (overview.raw as { data?: unknown })?.data ?? overview.raw,
        });
      },
    },
  },
};
