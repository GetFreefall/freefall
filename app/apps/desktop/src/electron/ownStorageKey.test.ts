// oxlint-disable effecttsgo/node-builtin-import -- reads the file it tests
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, assert, describe, it } from "vite-plus/test";

import { ownStorage } from "./ownStorageKey.ts";

const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-key-"));
const file = NodePath.join(folder, "profile", "storage-key");
afterEach(() => NodeFS.rmSync(NodePath.dirname(file), { recursive: true, force: true }));

describe("Freefall's own storage key", () => {
  it("reads back after a restart what it wrote, and only the owner can read the key", () => {
    const written = ownStorage(() => file).encrypt("a login with é and 🎰");
    assert.strictEqual(ownStorage(() => file).decrypt(written), "a login with é and 🎰");
    assert.strictEqual(NodeFS.statSync(file).mode & 0o777, 0o600);
    assert.notInclude(written.toString("latin1"), "login");
  });

  it("refuses what was changed, or written by the keychain", () => {
    const storage = ownStorage(() => file);
    const written = storage.encrypt("secret");
    written[written.length - 1]! ^= 1;
    assert.throws(() => storage.decrypt(written));
    assert.throws(() => storage.decrypt(Buffer.from("v10abcdefghijklmnopqrstuvwxyz0123456789")));
  });

  it("never replaces a damaged key by itself", () => {
    NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
    NodeFS.writeFileSync(file, "short");
    assert.throws(() => ownStorage(() => file).encrypt("x"), /damaged/);
    assert.strictEqual(NodeFS.readFileSync(file, "utf8"), "short");
  });
});
