// A phone only allows alerts from a page with a safe address (https). Tailscale gives this computer
// one that only the owner's own devices can open: `tailscale serve`.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

// oxlint-disable-next-line t3code/no-global-process-runtime -- A program of its own, without Effect.
const HERE = process.platform;
const PLACES = {
  darwin: [
    "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
    "/opt/homebrew/bin/tailscale",
    "/usr/local/bin/tailscale",
  ],
  win32: [
    NodePath.join(process.env.ProgramFiles ?? "C:\\Program Files", "Tailscale", "tailscale.exe"),
  ],
  linux: ["/usr/bin/tailscale", "/usr/local/bin/tailscale", "/usr/sbin/tailscale"],
};
const NAME = HERE === "win32" ? "tailscale.exe" : "tailscale";
/** The first that nothing else uses becomes ours. */
const PORTS = [443, 8443, 10443];
const ASK_URL = /https:\/\/login\.tailscale\.com\/\S+/;
/** So long the owner gets to allow it on Tailscale's page. */
const ALLOW_MS = 30 * 60_000;
/** How often it looks whether that has happened, for when Tailscale's own program does not notice. */
const LOOK_MS = 4_000;
/** What the owner can open to sign in or switch it on. On Linux it has no window. */
const WINDOWS = {
  darwin: "/Applications/Tailscale.app",
  win32: NodePath.join(
    process.env.ProgramFiles ?? "C:\\Program Files",
    "Tailscale",
    "tailscale-ipn.exe",
  ),
};

/** Tests put their own program in its place. */
export function findTailscale(override = process.env.FREEFALL_TAILSCALE) {
  if (override) return override;
  const inPath = (process.env.PATH ?? "")
    .split(NodePath.delimiter)
    .filter(Boolean)
    .map((folder) => NodePath.join(folder, NAME));
  return [...(PLACES[HERE] ?? PLACES.linux), ...inPath].find((file) => NodeFS.existsSync(file));
}

// Without the first, the program of the Mac app opens a window instead of answering.
const env = () => ({ ...process.env, TAILSCALE_BE_CLI: "1" });

const ask = (program, args) =>
  new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      program,
      args,
      { env: env(), timeout: 10_000, windowsHide: true, maxBuffer: 20_000_000 },
      (error, stdout, stderr) =>
        error ? reject(new Error(stderr.trim() || error.message)) : resolve(stdout),
    );
  });

const tailscaleWindow = () => {
  const file = WINDOWS[HERE];
  return file !== undefined && NodeFS.existsSync(file) ? file : undefined;
};
export function openTailscale() {
  const file = tailscaleWindow();
  if (!file) return;
  const [program, ...args] = HERE === "darwin" ? ["/usr/bin/open", file] : [file];
  NodeChildProcess.spawn(program, args, { detached: true, stdio: "ignore" })
    .on("error", (error) => console.error(`Could not open Tailscale: ${error.message}`))
    .unref();
}

const isPhone = ({ OS }) => /^(ios|android)$/i.test(OS ?? "");
/** What helps the owner through it: who is signed in here, and whether that person may allow it. */
export function aboutNetwork({ Self, User, Peer, CurrentTailnet }) {
  const rights = Self?.CapMap;
  return {
    account: User?.[Self?.UserID]?.LoginName ?? "",
    // Old versions do not say it. Then Tailscale's own page does.
    mayAllow:
      !rights ||
      ["is-admin", "is-owner"].some((may) => `https://tailscale.com/cap/${may}` in rights),
    names: CurrentTailnet?.MagicDNSEnabled !== false,
    phone: Object.values(Peer ?? {}).some(isPhone),
  };
}

const handlersOf = (config, port) =>
  Object.entries(config?.Web ?? {})
    .filter(([place]) => place.endsWith(`:${port}`))
    .flatMap(([, { Handlers }]) => Object.entries(Handlers ?? {}));

/** Which port to use: the one that is ours already, or the first that is free. */
export function choosePort(config, target, before) {
  const root = (port) => handlersOf(config, port).find(([path]) => path === "/")?.[1]?.Proxy;
  const ours = PORTS.find((port) => root(port) === target);
  if (ours) return { port: ours, there: true };
  // Freefall can have moved to another port since.
  const moved = PORTS.find((port) => before !== undefined && root(port) === before);
  if (moved) return { port: moved, there: false };
  const free = PORTS.find((port) => config?.TCP?.[port] === undefined);
  return free === undefined ? undefined : { port: free, there: false };
}

/**
 * Keeps the safe address going to Freefall. `state.kind` is:
 * off, checking, missing (no Tailscale), stopped (not signed in or switched off), allow (the owner
 * has to say yes at `state.url`), preparing (the address gets its certificate), ready, failed.
 * The page asks to `open` again and again while its window is there, so every step goes on by itself.
 */
export function makeSafeAddress(onChange, lookMs = LOOK_MS) {
  let state = { kind: "off" };
  let waiting;
  let busy;
  /** Goes up when the owner stops it: what still runs from before then says nothing any more. */
  let turn = 0;
  const set = (next) => {
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    state = next;
    onChange(state);
  };
  const readStatus = async (program) => JSON.parse(await ask(program, ["status", "--json"]));

  const serve = (program, port, target, onAsk) =>
    new Promise((resolve, reject) => {
      const child = NodeChildProcess.spawn(
        program,
        ["serve", "--bg", "--yes", `--https=${port}`, target],
        { env: env(), windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
      );
      waiting = child;
      let said = "";
      const timer = setTimeout(() => child.kill(), ALLOW_MS);
      const listen = (text) => {
        said += text;
        const [url] = ASK_URL.exec(said) ?? [];
        // It goes on by itself as soon as the owner has said yes there.
        if (url) onAsk(url);
      };
      child.stdout.setEncoding("utf8").on("data", listen);
      child.stderr.setEncoding("utf8").on("data", listen);
      child.on("error", reject);
      child.on("close", (code) => {
        clearTimeout(timer);
        if (waiting === child) waiting = undefined;
        if (code === 0) resolve();
        else reject(new Error(said.trim().slice(-400) || "Tailscale did not answer"));
      });
    });

  /**
   * Opens the address, and waits for the owner's yes if Tailscale wants one. Its program waits too,
   * but not every version does, and it can miss a yes that came another way.
   */
  const openAddress = async ({ program, port, target, isThere, onAsk, isMine }) => {
    const until = Date.now() + ALLOW_MS;
    let asked = false;
    for (;;) {
      let looking;
      const hear = (url) => {
        onAsk(url);
        asked = true;
        let seen = 0;
        looking ??= setInterval(async () => {
          const { CertDomains } = await readStatus(program).catch(() => ({}));
          if (CertDomains?.length > 0) seen += 1;
          // Its own program had the time of a whole round to notice.
          if (seen === 2) waiting?.kill();
        }, lookMs);
      };
      const problem = await serve(program, port, target, hear).then(
        () => undefined,
        (error) => error,
      );
      clearInterval(looking);
      if (!isMine() || (await isThere())) return;
      if (!asked) throw problem ?? new Error("Tailscale did not open the address.");
      if (Date.now() > until) {
        throw new Error("Tailscale did not get your yes yet. Try again to go on.");
      }
      await new Promise((resolve) => setTimeout(resolve, lookMs));
      if (!isMine()) return;
    }
  };

  /** The first page over a new address takes some seconds: Tailscale gets the certificate then. */
  const warm = async (address) => {
    for (let round = 0; round < 6; round++) {
      try {
        const { status } = await fetch(address, { signal: AbortSignal.timeout(30_000) });
        if (status < 500) return true;
      } catch {
        // Not there yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
    return false;
  };

  const run = async (localPort, before) => {
    const mine = turn;
    const isMine = () => turn === mine;
    const say = (next) => {
      if (isMine()) set(next);
    };
    if (state.kind === "off" || state.kind === "failed") say({ kind: "checking" });
    const program = findTailscale();
    if (!program) return say({ kind: "missing" });
    try {
      const status = await readStatus(program);
      const name = String(status.Self?.DNSName ?? "").replace(/\.$/, "");
      if (status.BackendState !== "Running" || name === "") {
        return say({ kind: "stopped", canOpen: tailscaleWindow() !== undefined });
      }
      const about = aboutNetwork(status);
      const target = `http://127.0.0.1:${localPort}`;
      const readConfig = async () => JSON.parse(await ask(program, ["serve", "status", "--json"]));
      const chosen = choosePort(await readConfig(), target, before);
      if (!chosen) {
        return say({ kind: "failed", problem: "Other programs use all of Tailscale's addresses." });
      }
      if (!chosen.there) {
        await openAddress({
          program,
          port: chosen.port,
          target,
          isThere: async () => choosePort(await readConfig(), target)?.there === true,
          onAsk: (url) => say({ kind: "allow", url, ...about }),
          isMine,
        });
        if (!isMine()) return;
      }
      const address = `https://${name}${chosen.port === 443 ? "" : `:${chosen.port}`}`;
      const ready = { kind: "ready", address, target, ...about };
      if (state.kind === "ready" && state.address === address) return say(ready);
      say({ kind: "preparing", address, target });
      if (await warm(address)) say(ready);
      else {
        say({
          kind: "failed",
          problem: `${address} does not answer yet. A new address can take some minutes. Try again.`,
        });
      }
    } catch (error) {
      say({ kind: "failed", problem: error.message });
    }
  };

  return {
    state: () => state,
    /** Nothing happens when it is already busy, also when it waits for the owner's yes. */
    open: (localPort, before) => {
      busy ??= run(localPort, before).finally(() => {
        busy = undefined;
      });
      return busy;
    },
    async close() {
      turn += 1;
      waiting?.kill();
      const { address } = state;
      const program = findTailscale();
      if (address && program) {
        await ask(program, [
          "serve",
          `--https=${new URL(address).port || "443"}`,
          "--set-path=/",
          "off",
        ]);
      }
      set({ kind: "off" });
    },
    stop() {
      turn += 1;
      waiting?.kill();
    },
  };
}
