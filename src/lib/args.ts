/**
 * Tiny zero-dep argv parser. Just what the CLI needs.
 * Supports: --flag, --key=value, --key value, -k (short alias), positional args, --.
 */

export interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | boolean | string[]>;
}

export interface FlagSpec {
  /** Long name (--name) */
  name: string;
  /** Optional short alias (-n) */
  alias?: string;
  /** boolean | string | array */
  type?: "boolean" | "string" | "array";
}

export function parseArgs(argv: string[], specs: FlagSpec[] = []): ParsedArgs {
  const byLong = new Map(specs.map((s) => [s.name, s]));
  const byShort = new Map(specs.filter((s) => s.alias).map((s) => [s.alias!, s]));

  const positional: string[] = [];
  const flags: Record<string, string | boolean | string[]> = {};
  let i = 0;

  while (i < argv.length) {
    const tok = argv[i]!;

    if (tok === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }

    if (tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      const name = eq >= 0 ? tok.slice(2, eq) : tok.slice(2);
      const inline = eq >= 0 ? tok.slice(eq + 1) : undefined;
      const spec = byLong.get(name);
      i = applyFlag(flags, name, spec, inline, argv, i);
      continue;
    }

    if (tok.startsWith("-") && tok.length > 1) {
      const name = tok.slice(1);
      const spec = byShort.get(name);
      const longName = spec?.name ?? name;
      i = applyFlag(flags, longName, spec, undefined, argv, i);
      continue;
    }

    positional.push(tok);
    i += 1;
  }

  return { positional, flags };
}

function applyFlag(
  flags: Record<string, string | boolean | string[]>,
  name: string,
  spec: FlagSpec | undefined,
  inline: string | undefined,
  argv: string[],
  i: number,
): number {
  const type = spec?.type ?? (inline !== undefined ? "string" : "boolean");

  if (type === "boolean") {
    flags[name] = inline === undefined ? true : inline !== "false";
    return i + 1;
  }

  let value: string;
  if (inline !== undefined) {
    value = inline;
    i += 1;
  } else {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("-")) {
      throw new Error(`Flag --${name} requires a value`);
    }
    value = next;
    i += 2;
  }

  if (type === "array") {
    const existing = flags[name];
    if (Array.isArray(existing)) existing.push(value);
    else flags[name] = [value];
  } else {
    flags[name] = value;
  }
  return i;
}

export function flagString(flags: ParsedArgs["flags"], name: string, fallback?: string): string | undefined {
  const v = flags[name];
  if (typeof v === "string") return v;
  return fallback;
}

export function flagBool(flags: ParsedArgs["flags"], name: string): boolean {
  return flags[name] === true;
}

export function flagArray(flags: ParsedArgs["flags"], name: string): string[] {
  const v = flags[name];
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return v.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
}
