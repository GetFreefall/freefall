// oxlint-disable effecttsgo/node-builtin-import -- Plain file work around the one moment the app is not running.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import * as Schema from "effect/Schema";

/**
 * macOS only lets an app be replaced by its own updater (Squirrel) when both are signed with the same paid
 * certificate. Freefall has none, so it puts the new version in place itself: unpack it next to the app, look
 * at it, quit, change the two around, open again. The download was already checked against the release's hash.
 */
const execFile = NodeUtil.promisify(NodeChildProcess.execFile);
const WORK_PREFIX = ".freefall-update-";
export const DOWNLOAD_PAGE = "https://github.com/getfreefall/freefall/releases/latest";

/** Its message is for the user. */
export class FreefallUpdateError extends Schema.TaggedError<FreefallUpdateError>()(
  "FreefallUpdateError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}
export const isFreefallUpdateError = Schema.is(FreefallUpdateError);

export interface PreparedMacUpdate {
  readonly app: string;
  /** Holds the new version now, and the old one while they change places. */
  readonly work: string;
  readonly fresh: string;
}

/** `/Applications/Freefall.app` for the program inside it. */
export const appOf = (program: string): string | undefined => {
  const app = NodePath.resolve(program, "../../..");
  return app.endsWith(".app") ? app : undefined;
};

const plistValue = async (app: string, key: string): Promise<string> => {
  const plist = NodePath.join(app, "Contents/Info.plist");
  const { stdout } = await execFile("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plist]);
  return stdout.trim();
};

/** Finds out while the app still runs, not after it quit, that macOS will not let it change itself. */
const checkCanReplace = async (app: string): Promise<void> => {
  if (app.includes("/AppTranslocation/") || app.startsWith("/Volumes/")) {
    throw new FreefallUpdateError({
      message:
        "Freefall runs from the window it was installed from. Drag it to Applications, open it from there, and update again.",
    });
  }
  const probe = NodePath.join(app, "Contents", `${WORK_PREFIX}probe`);
  try {
    await NodeFSP.access(NodePath.dirname(app), NodeFSP.constants.W_OK);
    await NodeFSP.writeFile(probe, "");
    await NodeFSP.rm(probe);
  } catch (cause) {
    throw new FreefallUpdateError({
      message: `Your Mac does not let Freefall replace itself. Turn on Freefall in System Settings > Privacy & Security > App Management and try again, or download the new version from ${DOWNLOAD_PAGE}`,
      cause,
    });
  }
};

/** Unpacks the downloaded zip next to the app and makes sure it is a whole Freefall of that version. */
export const prepareMacUpdate = async (input: {
  readonly program: string;
  readonly zip: string;
  readonly version: string;
}): Promise<PreparedMacUpdate> => {
  const app = appOf(input.program);
  if (app === undefined) throw new Error(`Not inside an app: ${input.program}`);
  await checkCanReplace(app);
  const folder = NodePath.dirname(app);
  for (const name of await NodeFSP.readdir(folder)) {
    if (name.startsWith(WORK_PREFIX)) {
      await NodeFSP.rm(NodePath.join(folder, name), { recursive: true, force: true });
    }
  }
  // On the same disk as the app, so that changing places is one rename.
  const work = await NodeFSP.mkdtemp(NodePath.join(folder, WORK_PREFIX));
  try {
    const unpacked = NodePath.join(work, "new");
    await execFile("/usr/bin/ditto", ["-x", "-k", input.zip, unpacked]);
    const name = (await NodeFSP.readdir(unpacked)).find((entry) => entry.endsWith(".app"));
    if (name === undefined) throw new Error("There is no app in the download");
    const fresh = NodePath.join(unpacked, name);
    await execFile("/usr/bin/codesign", ["--verify", "--deep", "--strict", fresh]);
    const [ours, theirs, version] = await Promise.all([
      plistValue(app, "CFBundleIdentifier"),
      plistValue(fresh, "CFBundleIdentifier"),
      plistValue(fresh, "CFBundleShortVersionString"),
    ]);
    if (theirs !== ours) throw new Error(`The download is another app: ${theirs}`);
    if (version !== input.version) {
      throw new Error(`The download is version ${version}, not ${input.version}`);
    }
    return { app, work, fresh };
  } catch (cause) {
    await NodeFSP.rm(work, { recursive: true, force: true });
    throw new FreefallUpdateError({
      message: `The downloaded version is not whole. Try again, or download it from ${DOWNLOAD_PAGE}`,
      cause,
    });
  }
};

// Only `Contents` changes places: macOS lists a replaced .app twice for a while. If the new one does not get
// in, the old one goes back. It never touches an app that is still running.
const SWAP = `
pid=$1; app=$2; fresh=$3; work=$4; open=$5; shift 5
n=0
while kill -0 "$pid" 2>/dev/null; do
  n=$((n + 1))
  if [ "$n" -gt 1200 ]; then rm -rf "$work"; exit 1; fi
  sleep 0.1
done
if mv "$app/Contents" "$work/old"; then
  mv "$fresh/Contents" "$app/Contents" || mv "$work/old" "$app/Contents"
fi
touch "$app"
for try in 1 2 3 4 5; do
  "$open" "$@" "$app" && break
  sleep 1
done
rm -rf "$work"
`;

/** Leaves a small program behind that waits for this one to end. The caller quits. */
export const swapAfterQuit = (
  { app, work, fresh }: PreparedMacUpdate,
  environment: NodeJS.ProcessEnv,
  pid: number,
  open = "/usr/bin/open",
): void => {
  // The new app starts as if opened by hand: without what this one put in its own environment.
  const own = Object.entries(environment).flatMap(([name, value]) =>
    name.startsWith("FREEFALL_") && value !== undefined ? ["--env", `${name}=${value}`] : [],
  );
  NodeChildProcess.spawn(
    "/bin/sh",
    ["-c", SWAP, "freefall-update", String(pid), app, fresh, work, open, ...own],
    {
      cwd: "/",
      detached: true,
      env: { HOME: environment.HOME, USER: environment.USER, PATH: "/usr/bin:/bin" },
      stdio: "ignore",
    },
  ).unref();
};
