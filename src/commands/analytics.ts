import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import type { CommandGroup } from "./index.js";

export const analytics: CommandGroup = {
  summary: "Analytics — overview, conversation metrics, AI performance",
  subcommands: {
    overview: {
      summary: "Project analytics overview",
      flags: [{ name: "period", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = flags["period"] ? `?period=${flags["period"]}` : "";
        const res = await client.get<unknown>(`/api/projects/${pid}/analytics/overview${qs}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    "report-views": {
      summary: "List saved report views",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/projects/${pid}/report-views`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
