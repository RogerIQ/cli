import { describe, it, expect } from "vitest";
import { parseArgs, flagBool, flagString, flagArray } from "./args.js";

describe("parseArgs", () => {
  it("parses positionals", () => {
    const r = parseArgs(["foo", "bar"]);
    expect(r.positional).toEqual(["foo", "bar"]);
    expect(r.flags).toEqual({});
  });

  it("parses --flag (boolean)", () => {
    const r = parseArgs(["--json"], [{ name: "json", type: "boolean" }]);
    expect(r.flags["json"]).toBe(true);
  });

  it("parses --key value", () => {
    const r = parseArgs(["--api-key", "riq_xxx"], [{ name: "api-key", type: "string" }]);
    expect(r.flags["api-key"]).toBe("riq_xxx");
  });

  it("parses --key=value", () => {
    const r = parseArgs(["--api-key=riq_xxx"], [{ name: "api-key", type: "string" }]);
    expect(r.flags["api-key"]).toBe("riq_xxx");
  });

  it("parses short alias", () => {
    const r = parseArgs(["-q"], [{ name: "quiet", alias: "q", type: "boolean" }]);
    expect(r.flags["quiet"]).toBe(true);
  });

  it("collects array flags", () => {
    const r = parseArgs(
      ["--tag", "a", "--tag", "b"],
      [{ name: "tag", type: "array" }],
    );
    expect(r.flags["tag"]).toEqual(["a", "b"]);
  });

  it("treats -- as end-of-options", () => {
    const r = parseArgs(
      ["foo", "--", "--not-a-flag"],
      [{ name: "foo", type: "boolean" }],
    );
    expect(r.positional).toEqual(["foo", "--not-a-flag"]);
  });

  it("throws when string flag missing value", () => {
    expect(() =>
      parseArgs(["--api-key"], [{ name: "api-key", type: "string" }]),
    ).toThrow(/requires a value/);
  });

  it("stops at a flag it doesn't know", () => {
    const specs = [{ name: "internal", type: "boolean" as const }, { name: "sender-type", type: "string" as const }];
    expect(() => parseArgs(["con_1", "note", "--internl"], specs)).toThrow("Unknown flag --internl. Did you mean --internal?");
    expect(() => parseArgs(["--colour=red"], specs)).toThrow(/Unknown flag --colour\. See --help/);
    expect(() => parseArgs(["con_1", "- first point"], specs)).toThrow(/put -- before it/);
    expect(parseArgs(["con_1", "--internal", "--", "- first point"], specs)).toEqual({
      positional: ["con_1", "- first point"],
      flags: { internal: true },
    });
  });

  it("mixed positional + flags", () => {
    const r = parseArgs(
      ["reply", "con_123", "--internal", "Hello world"],
      [{ name: "internal", type: "boolean" }],
    );
    expect(r.positional).toEqual(["reply", "con_123", "Hello world"]);
    expect(r.flags["internal"]).toBe(true);
  });

  it("flagBool / flagString helpers", () => {
    const r = parseArgs(
      ["--mode", "copilot", "--json"],
      [
        { name: "mode", type: "string" },
        { name: "json", type: "boolean" },
      ],
    );
    expect(flagBool(r.flags, "json")).toBe(true);
    expect(flagString(r.flags, "mode")).toBe("copilot");
    expect(flagString(r.flags, "missing", "default")).toBe("default");
  });

  it("flagArray splits comma-separated strings", () => {
    const r = parseArgs(["--events", "a,b,c"], [{ name: "events", type: "string" }]);
    expect(flagArray(r.flags, "events")).toEqual(["a", "b", "c"]);
  });
});
