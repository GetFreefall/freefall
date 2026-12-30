// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers -- A plain child process, tied to this one by its IPC channel.
import * as NodeChildProcess from "node:child_process";

import * as Effect from "effect/Effect";

import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import { resourcePath, T3_HOME } from "./FreefallPaths.ts";
import { answerFrom } from "./FreefallPluginRequests.ts";
import * as DesktopLifecycle from "./DesktopLifecycle.ts";
import { makeComponentLogger } from "./DesktopObservability.ts";

// Runs resources/freefall/host.mjs: the plugins and the programs they keep running.
const RESTART_MS = 2_000;

const { logInfo, logWarning } = makeComponentLogger("freefall-host");

/** Runs the host until the app's scope closes, and starts it again when it falls over. */
export const start = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const { path } = environment;
  const script = resourcePath(environment, "host.mjs");
  const lifecycle = yield* DesktopLifecycle.DesktopLifecycle;
  const run = Effect.runForkWith(
    yield* Effect.context<DesktopLifecycle.DesktopLifecycleRuntimeServices>(),
  );
  answerFrom(path.join(environment.baseDir, "plugin-host.json"));
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      let child: NodeChildProcess.ChildProcess | undefined;
      let timer: NodeJS.Timeout | undefined;
      let stopped = false;
      const launch = () => {
        child = NodeChildProcess.spawn(
          process.execPath,
          [script, environment.baseDir, "--t3", T3_HOME],
          {
            env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
            stdio: ["ignore", "ignore", "pipe", "ipc"],
          },
        );
        child.stderr?.on("data", (text) => run(logWarning(String(text).trim())));
        // Settings > Import chose chats: they go in while our server is stopped.
        child.on("message", (message) => {
          if (message === "relaunch") run(lifecycle.relaunch("importing chats"));
        });
        child.on("error", (error) => run(logWarning("could not start", { error: error.message })));
        child.on("close", (code) => {
          if (stopped) return;
          run(logWarning("stopped, starting it again", { code }));
          timer = setTimeout(launch, RESTART_MS);
        });
      };
      launch();
      return () => {
        stopped = true;
        clearTimeout(timer);
        // Windows has no friendly way to stop a program: when the line is cut it stops by itself, and
        // first stops what the plugins run.
        if (environment.platform === "win32" && child?.connected) child.disconnect();
        else child?.kill("SIGTERM");
      };
    }),
    (stop) => Effect.sync(stop),
  );
  yield* logInfo("started", { script });
}).pipe(Effect.withSpan("desktop.freefallHost.start"));
