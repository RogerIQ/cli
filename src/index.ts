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

const VERSION = "1.0.0";

const GLOBAL_VALUE_FLAGS = new Set(["--project"]);

function findFirstPositionalIndex(tokens: string[]): number {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (tok === "--") return -1;
    if (GLOBAL_VALUE_FLAGS.has(tok)) {
      i += 1;
      continue;
    }
    if (tok.startsWith("-")) continue;
    return i;
  }
  return -1;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);

  // Locate the top-level command group from raw argv without consuming subcommand flags.
  const groupIdx = findFirstPositionalIndex(argv);
  const leadingTokens = groupIdx >= 0 ? argv.slice(0, groupIdx) : argv;
  const topParsed = parseArgs(leadingTokens, GLOBAL_FLAGS);

  setOutputOpts({
    json: flagBool(topParsed.flags, "json"),
    quiet: flagBool(topParsed.flags, "quiet"),
  });

  if (flagBool(topParsed.flags, "version") && groupIdx < 0) {
    process.stdout.write(`rogeriq ${VERSION}\n`);
    return;
  }

  if (groupIdx < 0) {
    printRootHelp();
    return;
  }

  const groupName = argv[groupIdx]!;
  const afterGroup = argv.slice(groupIdx + 1);

  const group = commands[groupName as keyof typeof commands];
  if (!group) {
    process.stderr.write(`Unknown command: ${groupName}\n`);
    printRootHelp();
    process.exit(1);
  }

  // Resolve subcommand from raw tokens after groupName so subcommand flags are preserved verbatim.
  const subIdx = findFirstPositionalIndex(afterGroup);
  const candidateSub = subIdx >= 0 ? afterGroup[subIdx] : undefined;
  const matchedSub =
    candidateSub && candidateSub !== "_default" && group.subcommands[candidateSub]
      ? candidateSub
      : undefined;

  const cmd: Command | undefined =
    (matchedSub ? group.subcommands[matchedSub] : undefined) ||
    group.subcommands["_default"];

  if (!cmd) {
    const wantsHelp =
      flagBool(topParsed.flags, "help") ||
      afterGroup.includes("--help") ||
      afterGroup.includes("-h");
    printGroupHelp(groupName, group);
    if (!wantsHelp) process.exit(1);
    return;
  }

  const cmdArgsRaw = matchedSub
    ? [...afterGroup.slice(0, subIdx), ...afterGroup.slice(subIdx + 1)]
    : afterGroup;

  const cmdParsed = parseArgs(cmdArgsRaw, [...GLOBAL_FLAGS, ...(cmd.flags ?? [])]);

  // Merge leading global flags with command-level global flags.
  const project = flagString(cmdParsed.flags, "project") ?? flagString(topParsed.flags, "project");
  if (project) cmdParsed.flags["project"] = project;
  if (flagBool(topParsed.flags, "help")) cmdParsed.flags["help"] = true;
  if (flagBool(topParsed.flags, "json")) cmdParsed.flags["json"] = true;
  if (flagBool(topParsed.flags, "quiet")) cmdParsed.flags["quiet"] = true;

  setOutputOpts({
    json: flagBool(cmdParsed.flags, "json"),
    quiet: flagBool(cmdParsed.flags, "quiet"),
  });

  if (flagBool(cmdParsed.flags, "help")) {
    printCommandHelp(groupName, matchedSub ?? "", cmd);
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
    "AI agents: see AGENTS.md, run `rogeriq mcp` (stdio), or `rogeriq mcp --remote` (hosted HTTP).",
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
  const heading = sub ? `rogeriq ${group} ${sub}` : `rogeriq ${group}`;
  const lines = [`${heading} — ${cmd.summary ?? ""}`];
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
