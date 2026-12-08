import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import type { CommandGroup } from "./index.js";

export const analytics: CommandGroup = {
  summary: "Analytics — overview, conversation metrics, AI performance",
  subcommands: {
    overview: {
      summary: "Project analytics overview",
      usage: "rogeriq analytics overview [--days 30]",
      flags: [
        { name: "days", type: "string" },
        { name: "period", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["days"]) {
          qs.set("days", String(flags["days"]));
        } else if (flags["period"]) {
          qs.set("period", String(flags["period"]));
        } else {
          qs.set("days", "30");
        }
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/analytics/overview?${qs}`);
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
