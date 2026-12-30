// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/process-env-in-effect -- A plain child process that exits before the server starts.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

import * as Effect from "effect/Effect";

import * as DesktopHomeOwner from "../backend/DesktopHomeOwner.ts";
import * as ElectronDialog from "../electron/ElectronDialog.ts";
import * as DesktopWindow from "../window/DesktopWindow.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import { resourcePath, T3_HOME } from "./FreefallPaths.ts";
import { makeComponentLogger } from "./DesktopObservability.ts";

const { logInfo, logWarning } = makeComponentLogger("freefall-import");

// The build writes "Freefall" over the original name in every text; the hard space keeps this one.
const T3_NAME = "T3\u00A0Code";

/** Copying takes seconds, and without a window it looks as if the app did not open. */
const BUSY = "Bringing your chats over…";

/** The whole of it takes seconds; a disk that hangs must not keep the app from opening. */
const TIMEOUT_MS = 10 * 60_000;

const runImport = (script: string, args: ReadonlyArray<string>) =>
  Effect.callback<string | undefined>((resume) => {
    const child = NodeChildProcess.spawn(process.execPath, [script, ...args], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["ignore", "ignore", "pipe"],
      timeout: TIMEOUT_MS,
    });
    let said = "";
    child.stderr.on("data", (text) => (said = `${said}${text}`.slice(-4000)));
    child.on("error", (error) => resume(Effect.succeed(error.message)));
    child.on("close", (code) =>
      resume(Effect.succeed(code === 0 ? undefined : said.trim() || `code ${code}`)),
    );
  });

/**
 * Runs before the server and the settings are read. The first time it offers to bring everything
 * over from T3 Code; later it carries out what was chosen in Settings. True when settings changed.
 */
export const run = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const dialog = yield* ElectronDialog.ElectronDialog;
  const windows = yield* DesktopWindow.DesktopWindow;
  const { path } = environment;
  const folder = path.join(environment.baseDir, "import");
  const script = resourcePath(environment, "import.mjs");
  const homes = ["--from", T3_HOME, "--to", environment.baseDir];

  const request = path.join(folder, "request.json");
  if (NodeFS.existsSync(request)) {
    yield* windows.showBusySplash(BUSY);
    if (yield* DesktopHomeOwner.awaitHomeAvailable()) {
      const problem = yield* runImport(script, ["chats", ...homes, "--request", request]);
      yield* problem === undefined ? logInfo("chats imported") : logWarning("failed", { problem });
    }
    NodeFS.rmSync(request, { force: true });
    return false;
  }

  const asked = path.join(folder, "asked");
  if (
    NodeFS.existsSync(asked) ||
    NodeFS.existsSync(path.join(environment.stateDir, "statev2.sqlite")) ||
    !NodeFS.existsSync(path.join(T3_HOME, "userdata", "statev2.sqlite"))
  ) {
    return false;
  }
  const chosen =
    process.env.FREEFALL_FIRST_IMPORT ??
    ((yield* dialog.showMessageBox({
      type: "question",
      title: "Welcome to Freefall",
      message: `Bring your chats over from ${T3_NAME}?`,
      detail: `Freefall copies all your chats, projects and settings. ${T3_NAME} keeps everything it has and can stay open.\n\nYou can also do this later, chat by chat, in Settings > Import.`,
      buttons: ["Import everything", "Start empty"],
      defaultId: 0,
      cancelId: 1,
    })).response === 0
      ? "everything"
      : "nothing");
  NodeFS.mkdirSync(folder, { recursive: true });
  NodeFS.writeFileSync(asked, chosen);
  if (chosen !== "everything") return false;
  yield* windows.showBusySplash(BUSY);
  const problem = yield* runImport(script, ["everything", ...homes]);
  if (problem !== undefined) {
    yield* logWarning("could not import everything", { problem });
    yield* dialog.showErrorBox(
      "Your chats could not be brought over",
      `Freefall starts empty. Nothing in ${T3_NAME} was changed. You can try again in Settings > Import.\n\n${problem.slice(0, 600)}`,
    );
    return false;
  }
  yield* logInfo("everything imported");
  return true;
}).pipe(
  Effect.catchCause((cause) => logWarning("import failed", { cause }).pipe(Effect.as(false))),
  Effect.withSpan("desktop.freefallImport"),
);
