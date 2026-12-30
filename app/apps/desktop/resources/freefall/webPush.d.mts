export interface Keys {
  readonly publicKey: string;
  readonly privateKey: JsonWebKey;
}
export function isPushAddress(address: unknown): boolean;
export function newKeys(): Keys;
export function lock(
  text: string,
  phone: { readonly p256dh: string; readonly auth: string },
  salt?: Uint8Array,
  sender?: Uint8Array,
): Uint8Array & { toString(encoding: "base64url"): string };
export function signature(address: string, keys: Keys, now?: number): string;
