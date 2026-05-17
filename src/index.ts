import { parseArgs, flagBool, flagString, type FlagSpec } from "./lib/args.js";
import { CliError } from "./lib/errors.js";
import { logError, setOutputOpts } from "./lib/output.js";
import { commands, type Command } from "./commands/index.js";

const GLOBAL_FLAGS: FlagSpec[] = [
  { name: "json", type: "boolean" },
  { name: "quiet", alias: "q", type: "boolean" },
  { name: "help", alias: "h", type: "boolean" },
  { name: "version", alias: "v", type: "boolean" },
  { name: "project", type: "string" },
];

const VERSION = "0.3.0";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);

  // Split global flags from subcommand args. Subcommand may have its own flags.
  const { positional, flags } = parseArgs(argv, GLOBAL_FLAGS);

  setOutputOpts({
    json: flagBool(flags, "json"),
    quiet: flagBool(flags, "quiet"),
  });

  if (flagBool(flags, "version")) {
    process.stdout.write(`rogeriq ${VERSION}\n`);
    return;
  }

  if (positional.length === 0) {
    printRootHelp();
    return;
  }
  // --help with no command also prints root help.
  // --help WITH a command falls through to per-command help below.

  const [groupName, ...rest] = positional;
  if (!groupName) {
    printRootHelp();
    process.exit(1);
  }
  const group = commands[groupName as keyof typeof commands];
  if (!group) {
    process.stderr.write(`Unknown command: ${groupName}\n`);
    printRootHelp();
    process.exit(1);
  }

  // Resolve subcommand
  const [subName, ...subArgs] = rest;
  const cmd: Command | undefined =
    (subName && group.subcommands[subName]) ||
    group.subcommands["_default"];
  if (!cmd) {
    printGroupHelp(groupName, group);
    process.exit(1);
  }

  // Re-parse with cmd-specific flags from the leftover args
  const cmdArgsRaw = subName && group.subcommands[subName] ? subArgs : rest;
  const cmdParsed = parseArgs(cmdArgsRaw, [...GLOBAL_FLAGS, ...(cmd.flags ?? [])]);

  // Merge project flag if set globally but not in cmd parse
  const project = flagString(cmdParsed.flags, "project") ?? flagString(flags, "project");
  if (project) cmdParsed.flags["project"] = project;
  // Propagate --help / --json / --quiet captured at the top level.
  if (flagBool(flags, "help")) cmdParsed.flags["help"] = true;
  if (flagBool(flags, "json")) cmdParsed.flags["json"] = true;
  if (flagBool(flags, "quiet")) cmdParsed.flags["quiet"] = true;

  if (flagBool(cmdParsed.flags, "help")) {
    printCommandHelp(groupName, subName ?? "", cmd);
    return;
  }

  try {
    await cmd.run(cmdParsed);
  } catch (e) {
    if (e instanceof CliError) {
      logError(e);
      process.exit(e.exitCode);
    }
    if (e instanceof Error) {
      logError(e);
      process.exit(1);
    }
    process.stderr.write(String(e) + "\n");
    process.exit(1);
  }
}

function printRootHelp(): void {
  const lines = [
    `rogeriq ${VERSION} — RogerIQ CLI`,
    "",
    "Usage:",
    "  rogeriq <command> <subcommand> [options]",
    "",
    "Commands:",
  ];
  for (const [name, group] of Object.entries(commands)) {
    lines.push(`  ${name.padEnd(16)} ${group.summary}`);
  }
  lines.push(
    "",
    "Global flags:",
    "  --json           Machine-readable JSON output (auto-enabled when piped)",
    "  --quiet, -q      Print only IDs",
    "  --project <id>   Override project ID for this command",
    "  --help, -h       Show help",
    "  --version, -v    Show version",
    "",
    "Auth:",
    "  rogeriq auth login --api-key riq_xxx",
    "  RIQ_API_KEY=riq_xxx rogeriq conversations list",
    "",
    "AI agents: see AGENTS.md or run `rogeriq mcp` for an MCP server.",
  );
  process.stdout.write(lines.join("\n") + "\n");
}

function printGroupHelp(name: string, group: typeof commands[keyof typeof commands]): void {
  const lines = [`rogeriq ${name} — ${group.summary}`, "", "Subcommands:"];
  for (const [subName, cmd] of Object.entries(group.subcommands)) {
    if (subName === "_default") continue;
    lines.push(`  ${subName.padEnd(16)} ${cmd.summary ?? ""}`);
  }
  process.stdout.write(lines.join("\n") + "\n");
}

function printCommandHelp(group: string, sub: string, cmd: Command): void {
  const lines = [`rogeriq ${group} ${sub} — ${cmd.summary ?? ""}`];
  if (cmd.usage) lines.push("", `Usage: ${cmd.usage}`);
  if (cmd.flags?.length) {
    lines.push("", "Flags:");
    for (const f of cmd.flags) {
      lines.push(`  --${f.name}${f.alias ? `, -${f.alias}` : ""}  (${f.type ?? "boolean"})`);
    }
  }
  if (cmd.examples?.length) {
    lines.push("", "Examples:");
    for (const ex of cmd.examples) lines.push(`  ${ex}`);
  }
  process.stdout.write(lines.join("\n") + "\n");
}

main();
