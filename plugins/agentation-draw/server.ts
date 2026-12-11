import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const PLUGIN_ID = "agentation-draw";
const ROUTE_BASE = `/api/v1/plugins/${PLUGIN_ID}/http`;
const DEFAULT_BUNDLE_PATH = join(
  homedir(),
  "agentation-repo/packages/agentation-extension/dist/page.js",
);
const MARKDOWN_PATH = /\.(md|markdown|mdx)$/i;
const RELOAD_POLL_MS = 1000;

const openerSourceSchema = z
  .object({
    kind: z.enum(["workspace", "host", "thread-storage"]),
    threadId: z.string().nullable(),
    environmentId: z.string().nullable(),
    projectId: z.string().nullable(),
    experimental_hostId: z.string().min(1).optional(),
  })
  .strict();

export const rpcContract = defineRpcContract({
  bundle: {
    input: z.null(),
    output: z.object({ source: z.string(), path: z.string() }).strict(),
  },
  markdownPage: {
    input: z
      .object({ source: openerSourceSchema, path: z.string().min(1) })
      .strict(),
    output: z
      .object({
        absolutePath: z.string(),
        pagePath: z.string(),
        pageUrl: z.string(),
      })
      .strict(),
  },
});

type OpenerSource = z.infer<typeof openerSourceSchema>;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** JSON in a <script> element: "<" is escaped so the text cannot close it. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function markdownPagePath(absolutePath: string): string {
  return `${ROUTE_BASE}/markdown?path=${encodeURIComponent(absolutePath)}`;
}

/**
 * The page the browser tab and the file preview load. page.js renders the
 * embedded text with each block marked by its source lines, then mounts the
 * toolbar. The page reloads when the file changes, so an agent's edit shows
 * at once; Agentation keeps its notes in localStorage, so they survive it.
 */
function markdownShell(absolutePath: string, text: string, version: string) {
  const versionUrl = `${ROUTE_BASE}/markdown/version?path=${encodeURIComponent(absolutePath)}`;
  return `<!doctype html>
<html lang="en" data-agentation-extension="on">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(basename(absolutePath))}</title>
</head>
<body>
<script type="text/markdown" data-md-source="${escapeHtml(absolutePath)}" data-encoding="json">${scriptJson(text)}</script>
<script src="${ROUTE_BASE}/page.js"></script>
<script>
(() => {
  const version = ${scriptJson(version)};
  const url = ${scriptJson(versionUrl)};
  setInterval(async () => {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (response.ok && (await response.text()) !== version) location.reload();
    } catch {}
  }, ${RELOAD_POLL_MS});
})();
</script>
</body>
</html>`;
}

async function markdownFileVersion(absolutePath: string): Promise<string> {
  const info = await stat(absolutePath);
  if (!info.isFile()) throw new Error(`${absolutePath} is not a file`);
  return `${info.mtimeMs}-${info.size}`;
}

function markdownPathFrom(query: string | undefined): string | null {
  if (!query || !isAbsolute(query) || !MARKDOWN_PATH.test(query)) return null;
  return query;
}

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    bundlePath: {
      type: "string",
      label: "Bundle path",
      default: DEFAULT_BUNDLE_PATH,
    },
  });

  async function readBundle() {
    const { bundlePath } = await settings.get();
    const path = bundlePath.trim() === "" ? DEFAULT_BUNDLE_PATH : bundlePath;
    try {
      return { source: await readFile(path, "utf8"), path };
    } catch {
      throw new Error(
        `Agentation bundle not found at ${path}. Run "pnpm --filter agentation-extension build" in the agentation checkout, or set the bundle path in the plugin settings.`,
      );
    }
  }

  /** Only files on this machine: a remote host's files are not on this disk. */
  async function absolutePathOf(
    source: OpenerSource,
    path: string,
  ): Promise<string> {
    const primaryHostId = (await bb.sdk.system.config()).primaryHostId;
    if (
      source.experimental_hostId !== undefined &&
      source.experimental_hostId !== primaryHostId
    ) {
      throw new Error("Agentation can open Markdown files on this machine only.");
    }
    if (source.kind === "thread-storage") {
      if (source.threadId === null) throw new Error("The file has no thread.");
      return join(
        bb.server.experimental_dataDir,
        "thread-storage",
        source.threadId,
        path,
      );
    }
    if (isAbsolute(path)) return path;
    if (source.environmentId === null) {
      throw new Error("Open the file from a thread to annotate it.");
    }
    const environment = await bb.sdk.environments.get({
      environmentId: source.environmentId,
    });
    if (!environment.path || environment.hostId !== primaryHostId) {
      throw new Error("Agentation can open Markdown files on this machine only.");
    }
    return join(environment.path, path);
  }

  bb.rpc.register(rpcContract, {
    bundle: () => readBundle(),
    async markdownPage({ source, path }) {
      const absolutePath = await absolutePathOf(source, path);
      if (!MARKDOWN_PATH.test(absolutePath)) {
        throw new Error(`${path} is not a Markdown file.`);
      }
      await markdownFileVersion(absolutePath);
      const pagePath = markdownPagePath(absolutePath);
      return {
        absolutePath,
        pagePath,
        pageUrl: `${bb.server.loopbackBaseUrl}${pagePath}`,
      };
    },
  });

  bb.http.route("GET", "/page.js", async () => {
    try {
      const { source } = await readBundle();
      return new Response(source, {
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    } catch (error) {
      return new Response(String(error), { status: 404 });
    }
  });

  bb.http.route("GET", "/markdown", async (context) => {
    const absolutePath = markdownPathFrom(context.req.query("path"));
    if (absolutePath === null) {
      return new Response("Give the absolute path of a .md file.", {
        status: 400,
      });
    }
    try {
      const version = await markdownFileVersion(absolutePath);
      const text = await readFile(absolutePath, "utf8");
      return new Response(markdownShell(absolutePath, text, version), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    } catch {
      return new Response(`Not found: ${absolutePath}`, { status: 404 });
    }
  });

  bb.http.route("GET", "/markdown/version", async (context) => {
    const absolutePath = markdownPathFrom(context.req.query("path"));
    if (absolutePath === null) return new Response("", { status: 400 });
    try {
      return new Response(await markdownFileVersion(absolutePath), {
        headers: { "Cache-Control": "no-store" },
      });
    } catch {
      return new Response("", { status: 404 });
    }
  });
}
