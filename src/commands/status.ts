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
        const parts = await Promise.allSettled([
          client.get<unknown>(`/api/projects/${pid}/conversations/count`),
          client.get<unknown>(`/api/projects/${pid}/agent/status`),
          client.get<unknown>(`/api/projects/${pid}/analytics/overview`),
        ]);
        const [conversations, agent, analytics] = parts.map((part) =>
          part.status === "fulfilled"
            ? ((part.value.raw as { data?: unknown })?.data ?? part.value.raw)
            : { error: (part.reason as Error).message },
        );
        emit({ project_id: pid, conversations, agent, analytics });
        // What worked is shown, and a script still learns that something didn't.
        const failed = parts.find((part) => part.status === "rejected");
        if (failed) throw failed.reason;
      },
    },
  },
};
