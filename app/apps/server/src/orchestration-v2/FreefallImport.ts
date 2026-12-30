// oxlint-disable effecttsgo/node-builtin-import -- One marker file that import.mjs leaves for the next start.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const marker = (baseDir: string) => NodePath.join(baseDir, "import", "just-imported");

/** Chats from T3 Code came into this database since the last start. */
export const justImported = (baseDir: string): boolean => NodeFS.existsSync(marker(baseDir));

export const forgetImport = (baseDir: string): void =>
  NodeFS.rmSync(marker(baseDir), { force: true });
