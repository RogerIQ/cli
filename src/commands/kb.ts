import { readFileSync, statSync } from "node:fs";
import { ApiClient } from "../lib/api-client.js";
import { emit } from "../lib/output.js";
import { CliError } from "../lib/errors.js";
import type { CommandGroup } from "./index.js";

export const kb: CommandGroup = {
  summary: "Knowledge base: articles, search, ingest, crawl",
  subcommands: {
    list: {
      summary: "List KB articles",
      flags: [{ name: "limit", type: "string" }, { name: "cursor", type: "string" }],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const qs = new URLSearchParams();
        if (flags["limit"]) qs.set("limit", flags["limit"] as string);
        if (flags["cursor"]) qs.set("cursor", flags["cursor"] as string);
        const suffix = qs.toString() ? `?${qs}` : "";
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/kb/articles${suffix}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    get: {
      summary: "Get one article",
      usage: "rogeriq kb get <article-id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb get <article-id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/kb/articles/${id}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    create: {
      summary: "Create an article",
      usage: "rogeriq kb create --title 'Title' [--content-file path.md] [--content 'inline'] [--category ...] [--status draft|published]",
      flags: [
        { name: "title", type: "string" },
        { name: "content", type: "string" },
        { name: "content-file", type: "string" },
        { name: "category", type: "string" },
        { name: "category-id", type: "string" },
        { name: "status", type: "string" },
      ],
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const title = flags["title"] as string | undefined;
        if (!title) throw new CliError("--title is required", "MISSING_TITLE", 1);
        let content = flags["content"] as string | undefined;
        if (flags["content-file"]) content = readFileSync(flags["content-file"] as string, "utf8");
        if (!content) throw new CliError("--content or --content-file is required", "MISSING_CONTENT", 1);
        const body: Record<string, unknown> = { title, content };
        const category = (flags["category"] ?? flags["category-id"]) as string | undefined;
        if (category) body["category"] = category;
        if (flags["status"]) body["status"] = flags["status"];
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/kb/articles`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    update: {
      summary: "Update an article",
      usage: "rogeriq kb update <id> [--title ...] [--content-file ...] [--category ...] [--status published|draft]",
      flags: [
        { name: "title", type: "string" },
        { name: "content", type: "string" },
        { name: "content-file", type: "string" },
        { name: "category", type: "string" },
        { name: "category-id", type: "string" },
        { name: "status", type: "string" },
      ],
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb update <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = {};
        if (flags["title"]) body["title"] = flags["title"];
        if (flags["content-file"]) body["content"] = readFileSync(flags["content-file"] as string, "utf8");
        else if (flags["content"]) body["content"] = flags["content"];
        const category = (flags["category"] ?? flags["category-id"]) as string | undefined;
        if (category) body["category"] = category;
        if (flags["status"]) body["status"] = flags["status"];
        if (Object.keys(body).length === 0) throw new CliError("No updates provided", "NO_UPDATES", 1);
        const res = await client.patch<unknown>(`/api/v1/projects/${pid}/kb/articles/${id}`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    delete: {
      summary: "Delete an article",
      usage: "rogeriq kb delete <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb delete <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        await client.del<unknown>(`/api/v1/projects/${pid}/kb/articles/${id}`);
        emit({ ok: true, deleted: id });
      },
    },
    publish: {
      summary: "Publish an article",
      usage: "rogeriq kb publish <id>",
      async run({ positional, flags }) {
        const [id] = positional;
        if (!id) throw new CliError("Usage: rogeriq kb publish <id>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/kb/articles/${id}/publish`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    search: {
      summary: "Search KB by query",
      usage: "rogeriq kb search 'how to refund'",
      async run({ positional, flags }) {
        const q = positional.join(" ");
        if (!q) throw new CliError("Usage: rogeriq kb search <query>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/v1/projects/${pid}/kb/search?q=${encodeURIComponent(q)}`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw, { idField: "sourceId" });
      },
    },
    "ingest-url": {
      summary: "Ingest a URL into the knowledge base",
      usage: "rogeriq kb ingest-url <url> [--category <cat>] [--status draft|published]",
      flags: [
        { name: "category", type: "string" },
        { name: "status", type: "string" },
      ],
      async run({ positional, flags }) {
        const [url] = positional;
        if (!url) throw new CliError("Usage: rogeriq kb ingest-url <url> [--category <cat>] [--status draft|published]", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const body: Record<string, unknown> = { url };
        if (flags["category"]) body["category"] = flags["category"];
        if (flags["status"]) body["status"] = flags["status"];
        const res = await client.post<unknown>(`/api/v1/projects/${pid}/kb/ingest-url`, body);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    ingest: {
      summary: "Ingest a URL or file as a KB article",
      usage: "rogeriq kb ingest <url-or-file> [--category <cat>] [--status draft|published]",
      flags: [
        { name: "category", type: "string" },
        { name: "status", type: "string" },
      ],
      async run({ positional, flags }) {
        const [target] = positional;
        if (!target) throw new CliError("Usage: rogeriq kb ingest <url-or-file>", "BAD_USAGE", 1);
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const isUrl = /^https?:\/\//.test(target);
        if (isUrl) {
          const body: Record<string, unknown> = { url: target };
          if (flags["category"]) body["category"] = flags["category"];
          if (flags["status"]) body["status"] = flags["status"];
          const res = await client.post<unknown>(`/api/v1/projects/${pid}/kb/ingest-url`, body);
          emit((res.raw as { data?: unknown })?.data ?? res.raw);
        } else {
          statSync(target);
          const content = readFileSync(target, "utf8");
          const title = target.split("/").pop()!.replace(/\.[^.]+$/, "");
          const body: Record<string, unknown> = { title, content };
          if (flags["category"]) body["category"] = flags["category"];
          if (flags["status"]) body["status"] = flags["status"];
          const res = await client.post<unknown>(`/api/v1/projects/${pid}/kb/articles`, body);
          emit((res.raw as { data?: unknown })?.data ?? res.raw);
        }
      },
    },
    crawl: {
      summary: "Start a site crawl (or list / get job status)",
      usage: "rogeriq kb crawl <url> | rogeriq kb crawl status <job-id> | rogeriq kb crawl list",
      async run({ positional, flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const [arg1, arg2] = positional;
        if (!arg1) throw new CliError("Usage: rogeriq kb crawl <url|status|list>", "BAD_USAGE", 1);
        if (arg1 === "list") {
          const res = await client.get<unknown>(`/api/projects/${pid}/kb/crawl`);
          emit((res.raw as { data?: unknown })?.data ?? res.raw);
          return;
        }
        if (arg1 === "status") {
          if (!arg2) throw new CliError("Usage: rogeriq kb crawl status <job-id>", "BAD_USAGE", 1);
          const res = await client.get<unknown>(`/api/projects/${pid}/kb/crawl/${arg2}`);
          emit((res.raw as { data?: unknown })?.data ?? res.raw);
          return;
        }
        const res = await client.post<unknown>(`/api/projects/${pid}/kb/crawl`, { url: arg1 });
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
    categories: {
      summary: "List KB categories",
      async run({ flags }) {
        const client = new ApiClient({ projectId: flags["project"] as string | undefined });
        const pid = client.requireProject();
        const res = await client.get<unknown>(`/api/projects/${pid}/kb/categories`);
        emit((res.raw as { data?: unknown })?.data ?? res.raw);
      },
    },
  },
};
