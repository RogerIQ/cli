import type { ParsedArgs, FlagSpec } from "../lib/args.js";
import { auth } from "./auth.js";
import { config } from "./config.js";
import { orgs } from "./orgs.js";
import { projects } from "./projects.js";
import { keys } from "./keys.js";
import { conversations } from "./conversations.js";
import { messages } from "./messages.js";
import { contacts } from "./contacts.js";
import { agent } from "./agent.js";
import { kb } from "./kb.js";
import { widget } from "./widget.js";
import { integrations } from "./integrations.js";
import { forms } from "./forms.js";
import { beacons } from "./beacons.js";
import { webhooks } from "./webhooks.js";
import { analytics } from "./analytics.js";
import { drafts } from "./drafts.js";
import { memory } from "./memory.js";
import { approvals } from "./approvals.js";
import { status } from "./status.js";
import { mcp } from "./mcp.js";

export interface Command {
  summary?: string;
  usage?: string;
  flags?: FlagSpec[];
  examples?: string[];
  run: (args: ParsedArgs) => Promise<void> | void;
}

export interface CommandGroup {
  summary: string;
  subcommands: Record<string, Command>;
}

export const commands: Record<string, CommandGroup> = {
  auth,
  config,
  orgs,
  projects,
  keys,
  conversations,
  messages,
  contacts,
  agent,
  drafts,
  memory,
  approvals,
  kb,
  widget,
  integrations,
  forms,
  beacons,
  webhooks,
  analytics,
  status,
  mcp,
};
