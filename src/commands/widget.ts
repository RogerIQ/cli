import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const widget: CommandGroup = {
  summary: "Configure the embeddable chat widget",
  subcommands: {
    config: {
      summary: "Get current widget config",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/widget/config`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    set: {
      summary: "Update widget config",
      usage: "rogeriq widget set [--theme dark|light] [--launcher circle|rounded] [--primary-color '#xxxxxx'] [--position bottom-right] [--json-patch '{...}']",
      flags: [
        { name: "theme", type: "string" },
        { name: "launcher", type: "string" },
        { name: "primary-color", type: "string" },
        { name: "position", type: "string" },
        { name: "welcome-message", type: "string" },
        { name: "json-patch", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        let body: Record<string, unknown> = {};
        if (flags["json-patch"]) {
          try { body = JSON.parse(flags["json-patch"] as string); }
          catch { throw new CliError("--json-patch must be valid JSON", "BAD_JSON", 1); }
        }
        if (flags["theme"]) body["theme"] = flags["theme"];
        if (flags["launcher"]) body["launcher_style"] = flags["launcher"];
        if (flags["primary-color"]) body["primary_color"] = flags["primary-color"];
        if (flags["position"]) body["position"] = flags["position"];
        if (flags["welcome-message"]) body["welcome_message"] = flags["welcome-message"];
        if (Object.keys(body).length === 0) throw new CliError("No fields to update", "NO_UPDATES", 1);
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/widget/config`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    snippet: {
      summary: "Print the install snippet (HTML <script>) for the widget",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/projects/${pid}/widget/snippet`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    "custom-fields": {
      summary: "List widget custom fields",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/projects/${pid}/widget/custom-fields`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
