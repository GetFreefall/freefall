// oxlint-disable effecttsgo/node-builtin-import -- Real apps, signed and zipped by macOS itself.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { prepareMacUpdate, swapAfterQuit } from "./freefallMacUpdate.ts";

const run = (program: string, ...args: ReadonlyArray<string>) =>
  NodeChildProcess.execFileSync(program, args, { stdio: "pipe" });

const makeApp = (folder: string, version: string, id = "local.freefall.app") => {
  const app = NodePath.join(folder, "Freefall.app");
  NodeFS.mkdirSync(NodePath.join(app, "Contents/MacOS"), { recursive: true });
  NodeFS.writeFileSync(
    NodePath.join(app, "Contents/Info.plist"),
    `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleExecutable</key><string>Freefall</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`,
  );
  const program = NodePath.join(app, "Contents/MacOS/Freefall");
  NodeFS.writeFileSync(program, `#!/bin/sh\necho ${version}\n`, { mode: 0o755 });
  run("/usr/bin/codesign", "--sign", "-", "--force", app);
  return { app, program };
};

describe.skipIf(HostProcess.Platform.defaultValue() !== "darwin")("a new version on a Mac", () => {
  let home: string;
  beforeEach(() => {
    home = NodeFS.realpathSync(
      NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-update-")),
    );
  });
  afterEach(() => NodeFS.rmSync(home, { recursive: true, force: true }));

  const setUp = (id?: string) => {
    const applications = NodePath.join(home, "Applications");
    const old = makeApp(applications, "1.0.0");
    const { app } = makeApp(NodePath.join(home, "release"), "1.1.0", id);
    const zip = NodePath.join(home, "update.zip");
    run("/usr/bin/ditto", "-c", "-k", "--keepParent", app, zip);
    return { applications, ...old, zip };
  };

  it("takes the place of the old one when that has quit, and is opened", async () => {
    const { applications, app, program, zip } = setUp();
    const prepared = await prepareMacUpdate({ program, zip, version: "1.1.0" });
    const said = NodePath.join(home, "opened");
    const open = NodePath.join(home, "open");
    NodeFS.writeFileSync(open, `#!/bin/sh\necho "$@" > "${said}"\n`, { mode: 0o755 });
    const running = NodeChildProcess.spawn("/bin/cat");
    swapAfterQuit(prepared, { FREEFALL_HOME: "/a b", SECRET: "x" }, running.pid!, open);
    expect(String(run(program)).trim()).toBe("1.0.0");
    running.stdin.end();

    await vi.waitFor(() => expect(NodeFS.readdirSync(applications)).toEqual(["Freefall.app"]), {
      timeout: 5_000,
    });
    expect(String(run(program)).trim()).toBe("1.1.0");
    run("/usr/bin/codesign", "--verify", "--strict", app);
    expect(NodeFS.readFileSync(said, "utf8").trim()).toBe(`--env FREEFALL_HOME=/a b ${app}`);
  });

  it("refuses another app, another version and a broken download, and leaves nothing behind", async () => {
    const { applications, program, zip } = setUp("com.example.other");
    await expect(prepareMacUpdate({ program, zip, version: "1.1.0" })).rejects.toThrow("not whole");
    const good = setUp();
    await expect(prepareMacUpdate({ program, zip: good.zip, version: "1.2.0" })).rejects.toThrow(
      "not whole",
    );
    NodeFS.writeFileSync(good.zip, "half a file");
    await expect(prepareMacUpdate({ program, zip: good.zip, version: "1.1.0" })).rejects.toThrow(
      "not whole",
    );
    expect(NodeFS.readdirSync(applications)).toEqual(["Freefall.app"]);
    expect(String(run(program)).trim()).toBe("1.0.0");
  });

  it("says what to do when it may not change its own app", async () => {
    const { applications, program, zip } = setUp();
    NodeFS.chmodSync(applications, 0o555);
    await expect(prepareMacUpdate({ program, zip, version: "1.1.0" })).rejects.toThrow(
      "App Management",
    );
    NodeFS.chmodSync(applications, 0o755);
  });
});
