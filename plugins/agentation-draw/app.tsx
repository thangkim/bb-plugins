import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import {
  definePluginApp,
  useBbNavigate,
  useRpc,
  type ExperimentalPluginBrowserToolbarActionProps,
  type PluginFileOpenerProps,
} from "@get-bb/plugin-sdk/app";
import {
  STATE_EXPRESSION,
  UNMOUNT_EXPRESSION,
  buildMountExpression,
} from "./page-script";
import type { rpcContract } from "./server";

const REMOUNT_RETRY_MS = 1000;

const enabledTabs = new Set<string>();

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function AgentationDrawAction({
  tabId,
  url,
  experimental_page: page,
}: ExperimentalPluginBrowserToolbarActionProps) {
  const rpc = useRpc<typeof rpcContract>();
  const [enabled, setEnabled] = useState(enabledTabs.has(tabId));
  const [error, setError] = useState<string | null>(null);

  const mount = useCallback(async () => {
    if (page === null) {
      return;
    }
    const { source } = await rpc.call("bundle", null);
    const mounted = await page.evaluate(buildMountExpression(source), {
      world: "main",
    });
    setEnabled(mounted === true);
  }, [page, rpc]);

  useEffect(() => {
    if (page === null || !enabledTabs.has(tabId)) {
      return;
    }
    let retry: number | undefined;
    const report = (cause: unknown) => setError(errorMessage(cause));
    const sync = async () => {
      const mounted = await page.evaluate(STATE_EXPRESSION, { world: "main" });
      if (mounted === true) {
        setEnabled(true);
        return;
      }
      await mount();
    };
    sync().catch(report);
    retry = window.setTimeout(() => {
      sync().catch(report);
    }, REMOUNT_RETRY_MS);
    return () => window.clearTimeout(retry);
  }, [mount, page, tabId, url]);

  const toggle = useCallback(() => {
    if (page === null) {
      return;
    }
    setError(null);
    if (enabled) {
      enabledTabs.delete(tabId);
      setEnabled(false);
      page
        .evaluate(UNMOUNT_EXPRESSION, { world: "main" })
        .catch((cause: unknown) => setError(errorMessage(cause)));
      return;
    }
    enabledTabs.add(tabId);
    setEnabled(true);
    mount().catch((cause: unknown) => {
      enabledTabs.delete(tabId);
      setEnabled(false);
      setError(errorMessage(cause));
    });
  }, [enabled, mount, page, tabId]);

  const label =
    page === null
      ? "Agentation Draw is available in the desktop app"
      : enabled
        ? "Hide Agentation Draw"
        : "Show Agentation Draw";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={enabled}
      disabled={page === null}
      onClick={toggle}
      title={error ?? label}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-state-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
        enabled ? "bg-state-active text-foreground" : "text-muted-foreground",
        error !== null && "text-destructive",
      )}
    >
      <Icon name="PenTool" aria-hidden />
    </button>
  );
}

type MarkdownPage =
  | { status: "loading" }
  | { status: "ready"; absolutePath: string; pagePath: string; pageUrl: string }
  | { status: "error"; message: string };

/**
 * Shows a Markdown file as the page the plugin serves: rendered, with the
 * toolbar on, so a note names the file and lines an agent edits.
 */
export function AgentationMarkdownOpener({
  path,
  source,
  Original,
}: PluginFileOpenerProps) {
  const rpc = useRpc<typeof rpcContract>();
  const { openUrl } = useBbNavigate();
  const { kind, threadId, environmentId, projectId } = source;
  const hostId = source.experimental_hostId;
  const requestKey = `${kind}|${threadId}|${environmentId}|${projectId}|${hostId}|${path}`;
  const [settled, setSettled] = useState<{
    key: string;
    page: MarkdownPage;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    rpc
      .call("markdownPage", {
        source: {
          kind,
          threadId,
          environmentId,
          projectId,
          ...(hostId === undefined ? {} : { experimental_hostId: hostId }),
        },
        path,
      })
      .then((page) => {
        if (!cancelled) setSettled({ key: requestKey, page: { status: "ready", ...page } });
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setSettled({ key: requestKey, page: { status: "error", message: errorMessage(cause) } });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rpc, kind, threadId, environmentId, projectId, hostId, path, requestKey]);

  const page: MarkdownPage =
    settled !== null && settled.key === requestKey ? settled.page : { status: "loading" };

  if (page.status === "loading") {
    return <div className="px-4 py-3 text-xs text-muted-foreground">Opening {path}…</div>;
  }
  if (page.status === "error") {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
          Agentation can't open this file: {page.message}
        </div>
        <Original />
      </div>
    );
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate" title={page.absolutePath}>
          {page.absolutePath}
        </span>
        <button
          type="button"
          onClick={() => openUrl(page.pageUrl)}
          className="shrink-0 rounded-md px-2 py-0.5 hover:bg-state-hover hover:text-foreground"
        >
          Open in Browser tab
        </button>
      </div>
      <iframe
        title={path}
        src={page.pagePath}
        className="min-h-0 w-full flex-1 border-0 bg-white"
      />
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_browserToolbarAction({
    id: "agentation-draw",
    title: "Agentation Draw",
    component: AgentationDrawAction,
  });
  app.slots.fileOpener({
    id: "agentation-markdown",
    title: "Markdown (Agentation)",
    extensions: ["md", "markdown", "mdx"],
    component: AgentationMarkdownOpener,
  });
});
