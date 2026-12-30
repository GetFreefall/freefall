// oxlint-disable effecttsgo/node-builtin-import -- Read while a prompt is put together, which cannot wait.
// What the plugins that are on want every agent to know. The plugin program writes it
// (apps/desktop/resources/freefall/forAgents.mjs), and each agent gets it before its chat starts.
import { setPluginNotes } from "@t3tools/provider-core/server/runtimeInstructions";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as NodeFS from "node:fs";

import * as ServerConfig from "./config.ts";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { baseDir } = yield* ServerConfig.ServerConfig;
    const file = (yield* Path.Path).join(baseDir, "plugins-for-agents.md");
    setPluginNotes(() => {
      try {
        return NodeFS.readFileSync(file, "utf8");
      } catch {
        // Freefall has never had a plugin.
        return "";
      }
    });
  }),
);
