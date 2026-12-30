// oxlint-disable effecttsgo/node-builtin-import -- stands in for a synchronous part of Electron
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const VERSION = 1;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Freefall's own key, in place of the macOS keychain. The keychain knows an app by its signature, and an
 * app without a paid certificate gets a new one with every build. So macOS asked for the owner's password
 * at each start, for the key of T3 Code even, because inside this app still has its name.
 * Like the logins of the agents, the key is a file that only the owner's account can read.
 */
export function ownStorage(keyFile: () => string) {
  const readKey = () => {
    const key = NodeFS.readFileSync(keyFile());
    if (key.length !== KEY_BYTES) throw new Error("The storage key is damaged");
    return key;
  };
  const key = () => {
    try {
      return readKey();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    NodeFS.mkdirSync(NodePath.dirname(keyFile()), { recursive: true });
    try {
      NodeFS.writeFileSync(keyFile(), NodeCrypto.randomBytes(KEY_BYTES), {
        flag: "wx",
        mode: 0o600,
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    return readKey();
  };
  return {
    encrypt(value: string): Buffer {
      const iv = NodeCrypto.randomBytes(IV_BYTES);
      const cipher = NodeCrypto.createCipheriv("aes-256-gcm", key(), iv);
      const text = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
      return Buffer.concat([Buffer.of(VERSION), iv, cipher.getAuthTag(), text]);
    },
    decrypt(value: Uint8Array): string {
      const bytes = Buffer.from(value);
      if (bytes[0] !== VERSION || bytes.length < 1 + IV_BYTES + TAG_BYTES) {
        throw new Error("Not written with Freefall's own key");
      }
      const iv = bytes.subarray(1, 1 + IV_BYTES);
      const tag = bytes.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
      const cipher = NodeCrypto.createDecipheriv("aes-256-gcm", key(), iv, {
        authTagLength: TAG_BYTES,
      });
      cipher.setAuthTag(tag);
      return (
        cipher.update(bytes.subarray(1 + IV_BYTES + TAG_BYTES), undefined, "utf8") +
        cipher.final("utf8")
      );
    },
  };
}
