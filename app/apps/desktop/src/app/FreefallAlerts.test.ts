// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers -- Runs a stand-in for Tailscale in an empty folder.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, assert, it, vi } from "vite-plus/test";

import { makeAlerts, type Message } from "../../resources/freefall/alerts.mjs";
import { aboutNetwork, choosePort, makeSafeAddress } from "../../resources/freefall/tailscale.mjs";
import { isPushAddress, lock, newKeys, signature } from "../../resources/freefall/webPush.mjs";

const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-alerts-"));
afterAll(() => NodeFS.rmSync(home, { recursive: true, force: true }));

const PHONE = {
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};

it("locks a text the way RFC 8291 shows it", () => {
  const locked = lock(
    "When I grow up, I want to be a watermelon",
    PHONE,
    Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
    Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
  );
  assert.equal(
    locked.toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

it("signs with the key the phone knows", () => {
  const keys = newKeys();
  const [, said, signed, key] = /^vapid t=([^.]+\.[^.]+)\.([^,]+), k=(.+)$/.exec(
    signature("https://web.push.apple.com/abc", keys),
  )!;
  assert.equal(key, keys.publicKey);
  const { d: _secret, ...open } = keys.privateKey;
  const publicKey = NodeCrypto.createPublicKey({
    key: open as NodeCrypto.JsonWebKey,
    format: "jwk",
  });
  assert.isTrue(
    NodeCrypto.verify(
      "sha256",
      Buffer.from(said!),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signed!, "base64url"),
    ),
  );
  const claims = JSON.parse(Buffer.from(said!.split(".")[1]!, "base64url").toString());
  assert.equal(claims.aud, "https://web.push.apple.com");
});

it("sends only to the push services of browsers", () => {
  assert.isTrue(isPushAddress("https://web.push.apple.com/abc"));
  assert.isTrue(isPushAddress("https://fcm.googleapis.com/fcm/send/abc"));
  assert.isFalse(isPushAddress("http://web.push.apple.com/abc"));
  assert.isFalse(isPushAddress("https://web.push.apple.com.example.com/abc"));
  assert.isFalse(isPushAddress("https://127.0.0.1/abc"));
  assert.isFalse(isPushAddress(null));
});

it("leaves the addresses of other programs alone", () => {
  const using = (port: number, proxy: string) => ({
    TCP: { [port]: { HTTPS: true } },
    Web: { [`mac.tail.ts.net:${port}`]: { Handlers: { "/": { Proxy: proxy } } } },
  });
  const ours = "http://127.0.0.1:3873";
  assert.deepEqual(choosePort({}, ours), { port: 443, there: false });
  assert.deepEqual(choosePort(using(443, "http://127.0.0.1:3000"), ours), {
    port: 8443,
    there: false,
  });
  assert.deepEqual(choosePort(using(8443, ours), ours), { port: 8443, there: true });
  assert.deepEqual(choosePort(using(443, "http://127.0.0.1:3900"), ours, "http://127.0.0.1:3900"), {
    port: 443,
    there: false,
  });
});

it("alerts a phone only when that is wanted", async () => {
  const sent: Message[] = [];
  let wants = { on: true, always: false };
  let answer = "sent";
  const alerts = makeAlerts({
    home,
    write: (file, text) => NodeFS.writeFileSync(file, text),
    wants: () => wants,
    refuse: (message) => new Error(message),
    send: async (_phone, message) => {
      sent.push(message);
      return answer;
    },
  });
  const subscription = { endpoint: "https://web.push.apple.com/abc", keys: PHONE };
  const chat = {
    phase: "completed",
    title: "  Fix the\ndoor ",
    project: "House",
    environmentId: "e",
    threadId: "t",
  };
  await alerts.run("chat", chat);
  assert.lengthOf(sent, 0);

  const { phones } = await alerts.run("add", { subscription, name: "iPhone" });
  assert.deepEqual(
    phones.map(({ name }) => name),
    ["iPhone"],
  );
  assert.notInclude(JSON.stringify(alerts.overview()), "web.push.apple.com");
  await alerts.run("add", { subscription, name: "iPhone" });
  assert.lengthOf(sent, 1);

  await alerts.run("chat", chat);
  assert.deepEqual(sent[1], {
    title: "Fix the door",
    body: "Finished · House",
    url: "/e/t",
    tag: "t",
  });
  await alerts.run("chat", { ...chat, phase: "running" });
  await alerts.run("here");
  await alerts.run("chat", chat);
  assert.lengthOf(sent, 2);
  wants = { on: true, always: true };
  await alerts.run("chat", { ...chat, phase: "waiting_for_input", project: "" });
  assert.equal(sent[2]?.body, "Has a question for you");
  wants = { on: false, always: true };
  await alerts.run("chat", chat);
  assert.lengthOf(sent, 3);

  // Nobody has used the computer since the chat ended: the owner had just left.
  wants = { on: true, always: false };
  vi.useFakeTimers();
  try {
    await alerts.run("here");
    await alerts.run("chat", chat);
    vi.advanceTimersByTime(60_000);
    await alerts.run("here");
    vi.advanceTimersByTime(180_000);
    assert.lengthOf(sent, 3);
    await alerts.run("here");
    await alerts.run("chat", chat);
    vi.advanceTimersByTime(121_000);
    assert.lengthOf(sent, 4);
  } finally {
    vi.useRealTimers();
  }

  // The owner took the app off the phone.
  wants = { on: true, always: true };
  answer = "gone";
  await alerts.run("chat", chat);
  assert.lengthOf(alerts.overview().phones, 0);
});

it("tries an alert again until it is out, unless it is old news", async () => {
  const folder = NodeFS.mkdtempSync(NodePath.join(home, "again-"));
  const sent: Message[] = [];
  let answer = "sent";
  const alerts = makeAlerts({
    home: folder,
    write: (file, text) => NodeFS.writeFileSync(file, text),
    wants: () => ({ on: true, always: false }),
    refuse: (message) => new Error(message),
    send: async (_phone, message) => {
      sent.push(message);
      return answer;
    },
  });
  const subscription = { endpoint: "https://web.push.apple.com/abc", keys: PHONE };
  await alerts.run("add", { subscription, name: "iPhone" });
  const chat = { phase: "completed", title: "Door", project: "", environmentId: "e" };
  const tries = () => sent.splice(0).map(({ body }) => body);
  tries();
  vi.useFakeTimers();
  try {
    answer = "getaddrinfo ENOTFOUND web.push.apple.com";
    await alerts.run("chat", { ...chat, threadId: "a" });
    await vi.advanceTimersByTimeAsync(31_000);
    assert.lengthOf(tries(), 2);
    answer = "sent";
    await vi.advanceTimersByTimeAsync(121_000);
    assert.lengthOf(tries(), 1);
    await vi.advanceTimersByTimeAsync(3_600_000);
    assert.lengthOf(tries(), 0);

    // It gives up after a while, and at once when the service says no.
    answer = "503 busy";
    await alerts.run("chat", { ...chat, threadId: "a" });
    await vi.advanceTimersByTimeAsync(3_600_000);
    assert.lengthOf(tries(), 4);
    answer = "400 BadJwtToken";
    await alerts.run("chat", { ...chat, threadId: "a" });
    await vi.advanceTimersByTimeAsync(3_600_000);
    assert.lengthOf(tries(), 1);

    // Newer news of the same chat takes its place, and an owner who is back sees it there.
    answer = "503 busy";
    await alerts.run("chat", { ...chat, threadId: "a" });
    answer = "sent";
    await alerts.run("chat", { ...chat, threadId: "a", phase: "waiting_for_input" });
    await vi.advanceTimersByTimeAsync(3_600_000);
    assert.deepEqual(tries(), ["Finished", "Has a question for you"]);
    answer = "503 busy";
    await alerts.run("chat", { ...chat, threadId: "a" });
    await vi.advanceTimersByTimeAsync(1_000);
    await alerts.run("here");
    await vi.advanceTimersByTimeAsync(3_600_000);
    assert.lengthOf(tries(), 1);
  } finally {
    vi.useRealTimers();
  }
});

it("keeps one place for a phone that gets a new address, with its name", async () => {
  const folder = NodeFS.mkdtempSync(NodePath.join(home, "was-"));
  const sent: Message[] = [];
  const alerts = makeAlerts({
    home: folder,
    write: (file, text) => NodeFS.writeFileSync(file, text),
    wants: () => ({ on: true, always: false }),
    refuse: (message) => new Error(message),
    send: async (_phone, message) => {
      sent.push(message);
      return "sent";
    },
  });
  const at = (path: string) => ({ endpoint: `https://web.push.apple.com/${path}`, keys: PHONE });
  const names = () => alerts.overview().phones.map(({ name }) => name);
  await alerts.run("add", { subscription: at("one"), name: "iPhone" });
  await alerts.run("add", { subscription: at("other"), name: "iPad" });
  await alerts.run("add", { subscription: at("two"), was: at("one").endpoint });
  assert.deepEqual(names(), ["iPad", "iPhone"]);
  const { id } = alerts.overview().phones[1]!;
  await alerts.run("add", { subscription: at("three"), was: id });
  // Both sides can tell of the same change, one after the other.
  await alerts.run("add", { subscription: at("three"), was: id, name: "iPhone" });
  assert.deepEqual(names(), ["iPad", "iPhone"]);
  assert.lengthOf(sent, 2);
});

// oxlint-disable-next-line t3code/no-real-time-wait-in-tests -- The program runs outside the test, with its own clock.
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// oxlint-disable-next-line t3code/no-global-process-runtime -- A test, without Effect.
it.skipIf(process.platform === "win32")(
  "waits for the owner's yes on Tailscale's page, then goes on by itself",
  async () => {
    const program = NodePath.join(home, "tailscale");
    const allowed = NodePath.join(home, "allowed");
    NodeFS.writeFileSync(
      program,
      `#!/bin/sh
case "$1 $2" in
"status --json") echo '{"BackendState":"Running","Self":{"DNSName":"mac.invalid."}}' ;;
"serve status") cat "${home}/config" 2>/dev/null || echo '{}' ;;
*) echo "To enable, visit:"; echo "  https://login.tailscale.com/f/serve?node=abc"
  while [ ! -e "${allowed}" ]; do sleep 0.05; done
  echo '{"TCP":{"443":{"HTTPS":true}},"Web":{"mac.invalid:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:4567"}}}}}' > "${home}/config" ;;
esac
`,
      { mode: 0o755 },
    );
    NodeFS.mkdirSync(NodePath.join(home, "userdata"));
    NodeFS.writeFileSync(NodePath.join(home, "userdata/server-runtime.json"), '{"port":4567}');
    process.env.FREEFALL_TAILSCALE = program;
    const alerts = makeAlerts({
      home,
      write: (file, text) => NodeFS.writeFileSync(file, text),
      wants: () => ({ on: true, always: false }),
      refuse: (message) => new Error(message),
    });
    const until = async (kind: string) => {
      for (let left = 100; left > 0; left--) {
        const { address } = alerts.overview();
        if (address.kind === kind) return address;
        await wait(50);
      }
      throw new Error(`Never ${kind}: ${JSON.stringify(alerts.overview().address)}`);
    };
    await alerts.run("open");
    assert.equal((await until("allow")).url, "https://login.tailscale.com/f/serve?node=abc");
    NodeFS.writeFileSync(allowed, "");
    assert.equal((await until("preparing")).address, "https://mac.invalid");
    alerts.stop();
    delete process.env.FREEFALL_TAILSCALE;
  },
);

it("knows who may allow the address, and whether a phone is in the network", () => {
  const me = { UserID: 7, CapMap: { "https://tailscale.com/cap/is-admin": null } };
  const status = {
    Self: me,
    User: { 7: { LoginName: "me@example.com" } },
    Peer: { a: { OS: "linux" }, b: { OS: "iOS" } },
    CurrentTailnet: { MagicDNSEnabled: true },
  };
  assert.deepEqual(aboutNetwork(status), {
    account: "me@example.com",
    mayAllow: true,
    names: true,
    phone: true,
  });
  const other = aboutNetwork({ ...status, Self: { UserID: 8, CapMap: {} }, Peer: undefined });
  assert.deepEqual([other.account, other.mayAllow, other.phone], ["", false, false]);
  // An old Tailscale says nothing about rights.
  assert.isTrue(aboutNetwork({ Self: { UserID: 7 } }).mayAllow);
});

// oxlint-disable-next-line t3code/no-global-process-runtime -- A test, without Effect.
it.skipIf(process.platform === "win32").each([
  ["ends without waiting", "exit 0"],
  ["never notices the yes", "exec sleep 60"],
])("goes on after the yes when Tailscale's program %s", async (_, then) => {
  const folder = NodeFS.mkdtempSync(NodePath.join(home, "yes-"));
  const allowed = NodePath.join(folder, "allowed");
  const program = NodePath.join(folder, "tailscale");
  NodeFS.writeFileSync(
    program,
    `#!/bin/sh
case "$1 $2" in
"status --json") [ -e "${allowed}" ] && C='"mac.invalid"'
  echo "{\\"BackendState\\":\\"Running\\",\\"Self\\":{\\"DNSName\\":\\"mac.invalid.\\"},\\"CertDomains\\":[$C]}" ;;
"serve status") cat "${folder}/config" 2>/dev/null || echo '{}' ;;
*) if [ -e "${allowed}" ]; then
    echo '{"TCP":{"443":{"HTTPS":true}},"Web":{"mac.invalid:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:4567"}}}}}' > "${folder}/config"; exit 0
  fi
  echo "https://login.tailscale.com/f/serve?node=abc"; ${then} ;;
esac
`,
    { mode: 0o755 },
  );
  process.env.FREEFALL_TAILSCALE = program;
  const kinds: string[] = [];
  const address = makeSafeAddress(({ kind }) => {
    kinds.push(kind);
    if (kind === "allow") NodeFS.writeFileSync(allowed, "");
    if (kind === "preparing") address.stop();
  }, 100);
  const running = address.open(4567);
  for (let left = 80; left > 0 && !kinds.includes("preparing"); left--) await wait(50);
  address.stop();
  delete process.env.FREEFALL_TAILSCALE;
  assert.deepEqual(kinds, ["checking", "allow", "preparing"]);
  void running;
});
