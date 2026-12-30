// Alerts on a phone: which phones want them, and when one is worth it.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { makeSafeAddress, openTailscale } from "./tailscale.mjs";
import { isPushAddress, newKeys, push } from "./webPush.mjs";

const MOST_PHONES = 20;
/** Somebody who used Freefall on the computer this short ago sees it there. */
const HERE_MS = 2 * 60_000;
/** One that could not be sent is tried again after these, such as when the internet is back. */
const AGAIN_MS = [30_000, 2 * 60_000, 10 * 60_000];
/** A push service that says no to an alert says so again; busy (429) or slow (408) goes over. */
const isFinal = (problem) => /^4(?!08|29)\d\d\b/.test(problem);

const WORDS = {
  completed: "Finished",
  failed: "Stopped: something went wrong",
  waiting_for_input: "Has a question for you",
  waiting_for_approval: "Asks for your permission",
};
const NOTHING = { keys: null, phones: [], open: false, target: null };

const line = (value, most) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, most) : "";

/** The phone can work this out too, and so find itself in the list. */
const idOf = (endpoint) => NodeCrypto.createHash("sha256").update(endpoint).digest("base64url");

/**
 * `home` is ~/.freefall, `write` writes a file whole, `wants` answers what the owner chose in the
 * settings, and `refuse` makes an error the page may see.
 */
export function makeAlerts({ home, write, wants, refuse, send = push }) {
  const file = NodePath.join(home, "alerts.json");
  /** By chat: alerts that wait to see whether the owner is still at the computer. */
  const later = new Map();
  let saved = NOTHING;
  try {
    saved = { ...NOTHING, ...JSON.parse(NodeFS.readFileSync(file, "utf8")) };
  } catch (error) {
    if (error.code !== "ENOENT") console.error(`Could not read ${file}: ${error.message}`);
  }
  const save = (change) => {
    saved = { ...saved, ...change };
    write(file, JSON.stringify(saved));
  };
  const keys = () => {
    if (saved.keys === null) save({ keys: newKeys() });
    return saved.keys;
  };
  let here = -Infinity;

  const address = makeSafeAddress(({ kind, target }) => {
    if (kind === "ready") save({ open: true, target });
  });
  /** Where Freefall's own server is; it says so in a file at each start. */
  const localPort = () => {
    try {
      const { port } = JSON.parse(
        NodeFS.readFileSync(NodePath.join(home, "userdata", "server-runtime.json"), "utf8"),
      );
      return Number.isInteger(port) ? port : undefined;
    } catch {
      return undefined;
    }
  };
  const open = () => {
    const port = localPort();
    if (port === undefined) throw refuse("Freefall is still starting. Try again in a moment.");
    void address.open(port, saved.target ?? undefined);
  };

  /** To every phone, or one. Forgets the ones that do not want alerts any more. */
  const tell = async (message, phones = saved.phones) => {
    const results = await Promise.all(phones.map((phone) => send(phone, message, keys())));
    const gone = new Set(phones.filter((_, at) => results[at] === "gone").map(({ id }) => id));
    if (gone.size > 0) save({ phones: saved.phones.filter(({ id }) => !gone.has(id)) });
    const problems = results.filter((result) => result !== "sent" && result !== "gone");
    for (const problem of problems) console.error(`An alert did not go out: ${problem}`);
    const again = phones.filter((_, at) => problems.includes(results[at]) && !isFinal(results[at]));
    return { sent: results.filter((result) => result === "sent").length, problems, again };
  };

  /** By chat: its newest alert. An older one that waits to be tried again then has no use. */
  const newest = new Map();
  /** Tries a chat's alert again until it is out, it is old news, or the owner is back. */
  const deliver = async (message) => {
    const since = Date.now();
    newest.set(message.tag, message);
    const go = async (phones, round) => {
      const { again } = await tell(message, phones);
      if (newest.get(message.tag) !== message) return;
      if (again.length === 0 || round >= AGAIN_MS.length) {
        newest.delete(message.tag);
        return;
      }
      setTimeout(() => {
        if (newest.get(message.tag) !== message) return;
        const { on, always } = wants();
        const left = again.filter(({ id }) => saved.phones.some((phone) => phone.id === id));
        if (on && (always || here <= since) && left.length > 0) void go(left, round + 1);
        else newest.delete(message.tag);
      }, AGAIN_MS[round]).unref();
    };
    await go(saved.phones, 0);
  };

  const overview = () => ({
    publicKey: keys().publicKey,
    phones: saved.phones.map(({ id, name, added }) => ({ id, name, added })),
    address: address.state(),
  });

  const actions = {
    /** Asks Tailscale for the safe address, or looks again after the owner has allowed it. */
    open,
    /** To sign in to Tailscale, or to switch it on. */
    tailscale: openTailscale,
    async close() {
      await address.close();
      save({ open: false, target: null });
    },
    /**
     * A phone where the owner has just allowed alerts. The same phone keeps one place in the list,
     * also with a new address: then `was` is the old one, or its id.
     */
    async add({ subscription, name, was }) {
      const { endpoint, keys: phoneKeys } = subscription ?? {};
      const isKey = (value, length) =>
        typeof value === "string" && Buffer.from(value, "base64url").length === length;
      if (!isPushAddress(endpoint)) throw refuse("This browser's alerts are not supported");
      if (!isKey(phoneKeys?.p256dh, 65) || !isKey(phoneKeys?.auth, 16)) {
        throw refuse("The phone did not send its keys");
      }
      const before = (phone) =>
        typeof was === "string" && (phone.endpoint === was || phone.id === was);
      const known =
        saved.phones.find((phone) => phone.endpoint === endpoint) ?? saved.phones.find(before);
      const phone = {
        id: idOf(endpoint),
        name: line(name, 60) || known?.name || "Phone",
        added: known?.added ?? new Date().toISOString(),
        endpoint,
        keys: { p256dh: phoneKeys.p256dh, auth: phoneKeys.auth },
      };
      save({
        phones: [...saved.phones.filter((other) => other !== known && !before(other)), phone].slice(
          -MOST_PHONES,
        ),
      });
      if (known) return;
      const { problems } = await tell(
        { title: "Freefall", body: "Alerts are on. This is how one looks.", url: "/" },
        [phone],
      );
      if (problems.length > 0) throw refuse(`The test alert did not go out: ${problems[0]}`);
    },
    remove({ id, endpoint }) {
      save({
        phones: saved.phones.filter((phone) => phone.id !== id && phone.endpoint !== endpoint),
      });
    },
    async test() {
      if (saved.phones.length === 0) throw refuse("No phone wants alerts yet");
      const { sent, problems } = await tell({
        title: "Freefall",
        body: "This is a test. Alerts work.",
        url: "/",
      });
      if (sent === 0) throw refuse(problems[0] ?? "The phone does not want alerts any more");
    },
    /** The owner does something in the app on the computer. */
    here() {
      here = Date.now();
    },
    /** From Freefall's server: a chat has finished, or needs the owner. */
    async chat({ phase, title, project, environmentId, threadId }) {
      const { on, always } = wants();
      const words = WORDS[phase];
      if (!on || !words || saved.phones.length === 0) return;
      const message = {
        title: line(title, 120) || "Freefall",
        body: [words, line(project, 60)].filter(Boolean).join(" · "),
        url: `/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`,
        tag: String(threadId),
      };
      newest.delete(message.tag);
      clearTimeout(later.get(message.tag));
      later.delete(message.tag);
      const left = here + HERE_MS - Date.now();
      if (always || left <= 0) return void (await deliver(message));
      // Maybe the owner has just left: they hear it when nobody has used the computer since.
      const before = here;
      const timer = setTimeout(() => {
        later.delete(message.tag);
        if (here === before && wants().on) void deliver(message);
      }, left);
      timer.unref();
      later.set(message.tag, timer);
    },
  };

  return {
    overview,
    async run(name, body) {
      if (!Object.hasOwn(actions, name)) throw refuse("Nothing here");
      await actions[name](body);
      return overview();
    },
    /** After a start: Freefall may be on another port than the address goes to. */
    start() {
      if (!saved.open || !wants().on) return;
      let tries = 0;
      const timer = setInterval(() => {
        tries += 1;
        if (localPort() === undefined && tries < 20) return;
        clearInterval(timer);
        try {
          open();
        } catch {
          // Freefall's server did not start; the next start tries again.
        }
      }, 3_000);
      timer.unref();
    },
    stop: () => address.stop(),
  };
}
