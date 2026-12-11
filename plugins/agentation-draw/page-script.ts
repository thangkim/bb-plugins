const STATE_EVENT = "agentation-extension:state";
const VERSION_KEY = "__bbAgentationDrawVersion";
const DISPOSE_KEY = "__AGENTATION_EXTENSION_DISPOSE__";
/**
 * Set by plugin builds that injected the bundle once per page. That copy keeps
 * listening for on/off and can't be removed, so such a page is switched off and
 * gets a fresh copy on every show instead of an "on" event.
 */
const LEGACY_LOADED_FLAG = "__bbAgentationDrawLoaded";

/** FNV-1a over the bundle: a rebuilt page.js gets a new version. */
function sourceVersion(source: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${source.length}-${(hash >>> 0).toString(36)}`;
}

export const STATE_EXPRESSION = `(() => !!document.getElementById("agentation-extension-root"))()`;

export const UNMOUNT_EXPRESSION = `(() => {
  document.documentElement.dataset.agentationExtension = "off";
  window.dispatchEvent(new CustomEvent(${JSON.stringify(STATE_EVENT)}, { detail: "off" }));
  return false;
})()`;

export function buildMountExpression(source: string): string {
  const version = sourceVersion(source);
  return `(async () => {
  if (document.readyState === "loading") {
    await new Promise((resolve) =>
      document.addEventListener("DOMContentLoaded", resolve, { once: true }),
    );
  }
  document.documentElement.dataset.agentationExtension = "on";
  const legacy = globalThis[${JSON.stringify(LEGACY_LOADED_FLAG)}] === true;
  if (!legacy && globalThis[${JSON.stringify(VERSION_KEY)}] === ${JSON.stringify(version)}) {
    window.dispatchEvent(new CustomEvent(${JSON.stringify(STATE_EVENT)}, { detail: "on" }));
  } else {
    if (legacy) window.dispatchEvent(new CustomEvent(${JSON.stringify(STATE_EVENT)}, { detail: "off" }));
    document.documentElement.dataset.agentationExtension = "on";
    // A different build is in the page: it steps aside (the bundle disposes it) and this one mounts.
    globalThis[${JSON.stringify(DISPOSE_KEY)}]?.();
    globalThis[${JSON.stringify(VERSION_KEY)}] = ${JSON.stringify(version)};
    (() => {
${source}
    })();
  }
  return !!document.getElementById("agentation-extension-root");
})()`;
}
