import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const DEFAULT_BUNDLE_PATH = join(
  homedir(),
  "agentation/packages/agentation-extension/dist/page.js",
);

export const rpcContract = defineRpcContract({
  bundle: {
    input: z.null(),
    output: z.object({ source: z.string(), path: z.string() }).strict(),
  },
});

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    bundlePath: {
      type: "string",
      label: "Bundle path",
      default: DEFAULT_BUNDLE_PATH,
    },
  });

  bb.rpc.register(rpcContract, {
    async bundle() {
      const { bundlePath } = await settings.get();
      const path = bundlePath.trim() === "" ? DEFAULT_BUNDLE_PATH : bundlePath;
      try {
        return { source: await readFile(path, "utf8"), path };
      } catch {
        throw new Error(
          `Agentation bundle not found at ${path}. Run "pnpm --filter agentation-extension build" in the agentation checkout, or set the bundle path in the plugin settings.`,
        );
      }
    },
  });
}
