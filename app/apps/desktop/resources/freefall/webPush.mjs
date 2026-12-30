// Sends an alert to a phone through the push service of its own browser (Apple, Google, Mozilla or
// Microsoft). The text is locked with a key only that phone has (RFC 8291), so the service that
// passes it on cannot read it.
import * as NodeCrypto from "node:crypto";

const RECORD_SIZE = 4096;
/** An alert that could not be delivered for this long is old news. */
const KEEP_SECONDS = 6 * 60 * 60;
/** Nothing is sent to any other address, whoever asks for it. */
const SERVICES = [
  /^web\.push\.apple\.com$/,
  /^[\w-]+\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[\w.-]+\.notify\.windows\.com$/,
];
// Apple wants somebody to write to about a sender that misbehaves, and checks only its shape.
const CONTACT = "mailto:freefall@example.com";

const encode = (bytes) => Buffer.from(bytes).toString("base64url");
const decode = (text) => Buffer.from(text, "base64url");
const derive = (secret, salt, info, length) =>
  Buffer.from(NodeCrypto.hkdfSync("sha256", secret, salt, info, length));

export function isPushAddress(address) {
  if (typeof address !== "string" || !URL.canParse(address)) return false;
  const { protocol, hostname, port } = new URL(address);
  return protocol === "https:" && port === "" && SERVICES.some((service) => service.test(hostname));
}

/** `publicKey` as a browser wants it, and the private one to sign with. */
export function newKeys() {
  const { privateKey } = NodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = privateKey.export({ format: "jwk" });
  return {
    publicKey: encode(Buffer.concat([Buffer.from([4]), decode(jwk.x), decode(jwk.y)])),
    privateKey: jwk,
  };
}

/** The locked text. `salt` and `sender` are only given in a test. */
export function lock(text, { p256dh, auth }, salt = NodeCrypto.randomBytes(16), sender) {
  const own = NodeCrypto.createECDH("prime256v1");
  if (sender) own.setPrivateKey(sender);
  else own.generateKeys();
  const phoneKey = decode(p256dh);
  const ownKey = own.getPublicKey();
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), phoneKey, ownKey]);
  const secret = derive(own.computeSecret(phoneKey), decode(auth), info, 32);
  const key = derive(secret, salt, "Content-Encoding: aes128gcm\0", 16);
  const nonce = derive(secret, salt, "Content-Encoding: nonce\0", 12);
  const cipher = NodeCrypto.createCipheriv("aes-128-gcm", key, nonce);
  const head = Buffer.alloc(21);
  salt.copy(head);
  head.writeUInt32BE(RECORD_SIZE, 16);
  head[20] = ownKey.length;
  // The 2 says that this is the last part.
  const body = [cipher.update(Buffer.from(text)), cipher.update(Buffer.from([2])), cipher.final()];
  return Buffer.concat([head, ownKey, ...body, cipher.getAuthTag()]);
}

/** Says who sends, so nobody else can send to this phone with the address alone. */
export function signature(address, { publicKey, privateKey }, now = Date.now()) {
  const part = (value) => encode(JSON.stringify(value));
  const claims = {
    aud: new URL(address).origin,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
    sub: CONTACT,
  };
  const said = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
  const signed = NodeCrypto.sign("sha256", Buffer.from(said), {
    key: NodeCrypto.createPrivateKey({ key: privateKey, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${said}.${encode(signed)}, k=${publicKey}`;
}

/** "sent", "gone" when the phone does not want alerts any more, or what went wrong. */
export async function push(phone, message, keys) {
  try {
    const response = await fetch(phone.endpoint, {
      method: "POST",
      headers: {
        Authorization: signature(phone.endpoint, keys),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(KEEP_SECONDS),
        Urgency: "high",
      },
      body: lock(JSON.stringify(message), phone.keys),
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
    });
    if (response.ok) return "sent";
    if (response.status === 404 || response.status === 410) return "gone";
    return `${response.status} ${(await response.text()).slice(0, 200)}`.trim();
  } catch (error) {
    return error.cause?.message ?? error.message;
  }
}
