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
      usage: "rogeriq widget set [--theme light|dark|auto] [--color '#xxxxxx'] [--position bottom-right|bottom-left] [--title '...'] [--subtitle '...'] [--greeting '...'] [--json-patch '{...}']",
      flags: [
        { name: "theme", type: "string" },
        { name: "color", type: "string" },
        { name: "primary-color", type: "string" },
        { name: "position", type: "string" },
        { name: "title", type: "string" },
        { name: "subtitle", type: "string" },
        { name: "greeting", type: "string" },
        { name: "welcome-message", type: "string" },
        { name: "json-patch", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        let body: Record<string, unknown> = {};
        if (flags["json-patch"]) {
          try {
            const parsed = JSON.parse(flags["json-patch"] as string);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("not object");
            }
            body = parsed as Record<string, unknown>;
          } catch {
            throw new CliError("--json-patch must be valid JSON", "BAD_JSON", 1);
          }
        }
        if (flags["theme"]) body["theme"] = flags["theme"];
        const color = (flags["color"] ?? flags["primary-color"]) as string | undefined;
        if (color) body["color"] = color;
        if (flags["position"]) body["position"] = flags["position"];
        const greeting = (flags["greeting"] ?? flags["welcome-message"]) as string | undefined;
        if (greeting) body["welcome_message"] = greeting;
        if (flags["title"] || flags["subtitle"]) {
          const existingLabels =
            body["labels_json"] && typeof body["labels_json"] === "object" && !Array.isArray(body["labels_json"])
              ? (body["labels_json"] as Record<string, unknown>)
              : {};
          const labels: Record<string, unknown> = { ...existingLabels };
          if (flags["title"]) labels["chatHeadingTitle"] = flags["title"];
          if (flags["subtitle"]) labels["chatHeadingSublabel"] = flags["subtitle"];
          body["labels_json"] = labels;
        }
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
