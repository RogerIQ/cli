import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const approvals: CommandGroup = {
  summary: "Review, approve, or reject pending AI action approvals",
  subcommands: {
    list: {
      summary: "List action approvals",
      usage: "rogeriq approvals list [--status pending|executed|rejected|all]",
      flags: [{ name: "status", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["status"]) qs.set("status", String(flags["status"]));
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/approvals${suffix}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    approve: {
      summary: "Approve and execute a pending action",
      usage: "rogeriq approvals approve <action-id>",
      async run({ positional, flags }) {
        const [actionId] = positional;
        if (!actionId) throw new CliError("Usage: rogeriq approvals approve <action-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/approvals/${actionId}/approve`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    reject: {
      summary: "Reject a pending action",
      usage: "rogeriq approvals reject <action-id> [--reason '...']",
      flags: [{ name: "reason", type: "string" }],
      async run({ positional, flags }) {
        const [actionId] = positional;
        if (!actionId) throw new CliError("Usage: rogeriq approvals reject <action-id> [--reason '...']", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {};
        if (flags["reason"]) body["reason"] = flags["reason"];
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/approvals/${actionId}/reject`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
