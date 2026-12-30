import * as NodeServices from "@effect/platform-node/NodeServices";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- One call of codesign in a hook of electron-builder.
import * as NodeChildProcess from "node:child_process";
import * as NodeModule from "node:module";
import * as NodeUtil from "node:util";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

interface AfterPackContext {
  readonly appOutDir: string;
  readonly packager: { readonly appInfo: { readonly productFilename: string } };
}

const prepareServerCompileCache: (context: AfterPackContext) => Promise<void> =
  NodeModule.createRequire(import.meta.url)("./prepare-server-compile-cache.cjs");

// A fixed mtime keeps an unchanged loose asset's ZIP entry byte-identical across builds,
// so the Mac updater can reuse it instead of downloading it again.
// Seconds since the epoch, as `utimes` takes them.
const assetModifiedTime = Date.UTC(2000, 0, 1, 12) / 1000;

class UnpackedAssetsSymlinkError extends Schema.TaggedError<UnpackedAssetsSymlinkError>()(
  "UnpackedAssetsSymlinkError",
  { path: Schema.String },
) {
  override get message() {
    return `Unexpected symlink in unpacked client assets: ${this.path}`;
  }
}

class ServerCompileCacheError extends Schema.TaggedError<ServerCompileCacheError>()(
  "ServerCompileCacheError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return "Preparing the server compile cache failed";
  }
}

const pinUnpackedAssetTimes = Effect.fn("pinUnpackedAssetTimes")(function* (
  context: AfterPackContext,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const assets = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
    "Contents/Resources/app.asar.unpacked/apps/server/dist/client/assets",
  );
  const actual = yield* fs
    .realPath(assets)
    .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined));
  if (actual === undefined) return;
  const expected = path.join(
    yield* fs.realPath(context.appOutDir),
    path.relative(context.appOutDir, assets),
  );
  // Never follow a staged link out of the build tree.
  if (actual !== expected) return yield* new UnpackedAssetsSymlinkError({ path: assets });
  for (const entry of yield* fs.readDirectoryEntries(actual)) {
    // Directory entries report symlinks as their own type, so `utimes` only touches regular files.
    if (entry.type === "File") {
      yield* fs.utimes(path.join(actual, entry.name), assetModifiedTime, assetModifiedTime);
    }
  }
});

// electron-builder tells an app where to look for a newer version only when it also makes the files to
// install. The app that build-freefall.sh puts in /Applications wants to know it too.
const writeUpdateFeed = Effect.fn("writeUpdateFeed")(function* (context: AfterPackContext) {
  const repository = yield* Config.String("T3CODE_DESKTOP_UPDATE_REPOSITORY").pipe(
    Config.withDefault(""),
  );
  const [owner, repo] = repository.split("/");
  if (!owner || !repo) return;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
    "Contents/Resources/app-update.yml",
  );
  if (yield* fs.exists(file)) return;
  yield* fs.writeFileString(
    file,
    `provider: github\nowner: ${owner}\nrepo: ${repo}\nupdaterCacheDirName: freefall-updater\n`,
  );
});

class SignatureError extends Schema.TaggedError<SignatureError>()("SignatureError", {
  cause: Schema.Defect(),
}) {
  override get message() {
    return "Giving the app a name that stays the same failed";
  }
}

/** What macOS remembers an app by, in the permissions the user gave it. */
export const SAME_APP = 'designated => identifier "local.freefall.app"';

// Without a paid certificate macOS knows an app by the exact bytes of its program, so it forgot every
// permission with each update. This says that whatever is called local.freefall.app is the same app. The step
// after this one (electronFuses, resetAdHocDarwinSignature) signs again and keeps it.
const keepPermissions = Effect.fn("keepPermissions")(function* (context: AfterPackContext) {
  const path = yield* Path.Path;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const sign = (...options: readonly string[]) =>
    Effect.tryPromise({
      try: () =>
        NodeUtil.promisify(NodeChildProcess.execFile)("/usr/bin/codesign", [
          "--force",
          "--sign",
          "-",
          "--preserve-metadata=entitlements,flags,runtime",
          ...options,
          app,
        ]),
      catch: (cause) => new SignatureError({ cause }),
    });
  // Everything in it first: a helper has another name, and may not claim this one.
  yield* sign("--deep");
  yield* sign(`-r=${SAME_APP}`);
});

const afterPackEffect = Effect.fn("macosAfterPack")(function* (context: AfterPackContext) {
  yield* writeUpdateFeed(context);
  yield* pinUnpackedAssetTimes(context);
  yield* Effect.tryPromise({
    try: () => prepareServerCompileCache(context),
    catch: (cause) => new ServerCompileCacheError({ cause }),
  });
  yield* keepPermissions(context);
});

export default function afterPack(context: AfterPackContext): Promise<void> {
  return afterPackEffect(context).pipe(Effect.provide(NodeServices.layer), Effect.runPromise);
}
