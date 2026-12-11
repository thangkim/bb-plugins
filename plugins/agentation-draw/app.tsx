import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import {
  definePluginApp,
  useRpc,
  type ExperimentalPluginBrowserToolbarActionProps,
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

export default definePluginApp((app) => {
  app.slots.experimental_browserToolbarAction({
    id: "agentation-draw",
    title: "Agentation Draw",
    component: AgentationDrawAction,
  });
});
