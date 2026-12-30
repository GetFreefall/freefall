# Freefall

Our own desktop app, next to T3 Code. Built from T3 Code's source (MIT, see LICENSE). Unofficial: not made by or connected to T3 Tools, Inc.
T3 Code itself is never changed by it: other app, other folder (`~/.freefall`), other port (3873).

This folder is the app around it: window, server, plugins, import, icon. What you see is in `../web`; everything that is only for Freefall hangs on `IS_FREEFALL` in
`apps/web/src/freefall/mode.ts` there.

- **Change what you see:** edit `../web/apps/web`, then `scripts/build-freefall.sh web` here. It lands in `~/.freefall/frontend` and the open app loads it by itself.
  Never build Freefall things into `apps/web/dist`: that one is T3 Code's.
- **Change the app around it:** quit Freefall, then `scripts/build-freefall.sh` (about a minute). It also installs it in `/Applications`.
  macOS then asks its questions again (Documents, data from other apps), because the app is not signed with a paid certificate. Until the owner clicks Allow, the app waits.
- **Not the macOS keychain:** the app keeps its own key (`electron/ownStorageKey.ts`, file `storage-key` in `~/Library/Application Support/freefall`). The keychain asked for the owner's password at each start.
- **Plugins:** `apps/desktop/resources/freefall/host.mjs` finds them, serves them and runs their programs. The guide for whoever makes one: `PLUGINS.md` next to it.
  They cost nothing while nothing happens: folders are watched, pages wait for news (`/api/plugins?since=`), and a plugin's code loads when it is opened (`shows`).
- **Built in, for everybody:** the glow, the tabs above the chats (`SidebarTabs.tsx`), approval cards in the chat (`src/approval`, the agents hear of them in `runtimeInstructions.ts`), Import,
  and in Settings > Plugins with a switch (`builtIn.ts`; the maker has none, owner): chat faces (`faces/`), the prompt shelf (`prompts/`), video frames (`frames/`: "Use a frame" on every video, drawing on it with the tools of the message box), the plugin maker (`maker/`) and phone alerts (`alerts/`). The owner decides what is built in: ask.
- **Every agent knows the plugins that are on** (owner: the user does not see it): `"agents"` in a `plugin.json`, else its description. `forAgents.mjs` writes `~/.freefall/plugins-for-agents.md`, `freefallPluginNotes.ts` in the server puts it in the
  text each agent gets before a chat starts. At most 3,600 bytes for all of them together, because Codex cuts off more.
- **Share** (Settings > Plugins > a plugin): `share.mjs` looks for keys, paths of one computer and programs outside the folder, and makes the zip (`zip.mjs`) that "From a file" takes.
- **macOS asks for the owner's folders again after every new build.** Until somebody clicks Allow, the server and the plugin program stand still in `open`. The page says so (`startsOnMac.ts`); an agent cannot click it.
- **A plugin works on Windows, Mac and Linux.** What differs is in `resources/freefall/system.mjs`; `manifest.mjs` finds what would not work and is `.check.mjs` in the plugins folder.
- **Settings** are nine places with tabs: `src/freefall/settings/places.ts`. A new page has to get a place there (a test says so). What is below a row folds with `foldable`.
- **Marketplace** (Settings > Plugins > Browse): `market.mjs` reads `list.json` on the branch `published` of github.com/getfreefall/marketplace when somebody opens Browse, and twice a day while a plugin from there is
  installed. It adds only the exact file of the list (sha256), never on by itself, and never over a plugin of the owner with the same id. `blocked.json` there switches a bad one off everywhere. Another address: `FREEFALL_MARKET`.
- **Newer versions of Freefall** come from the releases on github.com/getfreefall/freefall (`updates/`, `electron/ElectronUpdater.ts`): it looks 15 seconds after the start and then every hour, downloads by itself, and waits for
  a click. The number is our own (`FREEFALL_VERSION`, for a release the one that is filled in on GitHub); the server and the page keep the number of the T3 Code underneath, because lists of models and other servers go by it.
  Raise `FREEFALL_VERSION` after a release. Windows and Linux use electron-updater as it is. macOS refuses that without a paid certificate, so `electron/freefallMacUpdate.ts` changes `Contents` itself after the app quit.
  Its downloads are in a folder of their own (`freefall-updater`): the packed app is still called `t3code` inside, and would use T3 Code's. `scripts/try-update.mjs` does a whole update; GitHub runs it on all three systems.
  A frontend in `~/.freefall/frontend` only counts for the version in its file `made-for`.
- **A new chat has no project** until one is chosen under the message box (`src/freefall/DraftProjectChip.tsx`).
- **A plugin written like the app itself** goes in `../web/apps/web/plugins/<name>`; `vite.plugin.config.ts` there builds it. What a plugin may take from the app stands in `src/freefall/kit.ts`.
- **Import:** `import.mjs` next to it only reads `~/.t3`. A chat that comes in is never carried on by our server by itself (`FreefallImport.ts` in the server), or two apps would do the same work.
- **A name in a text:** the builds write "Freefall" over "T3 Code" with a normal space, and over "T3 thread" and the like. The rule stands twice and has to say the same: `scripts/lib/freefall-name.ts` here and
  `apps/web/vite/freefallName.ts` in the frontend. Only ChatGPT still hears the old name (`CODEX_CLIENT_NAME`): the list of models may depend on it. To mention T3 Code itself, use a hard space (`T3\u00A0Code`).
- **Nothing is counted for T3, and there is no T3 Connect:** `AnalyticsService.ts` does nothing, `hasCloudPublicConfig.ts` is off, `DesktopClerk.ts` has no login, and the frontend hides Connect
  behind `IS_FREEFALL`. After merging a newer T3 Code, check that `ingest.t3.codes` is nowhere in the built app.
- **The only thing that asks T3 for anything is the model list** (`ModelManifest.ts`, the owner wants it). Off on 2026-12-28: version checks (`npmRelease.ts`, `selfUpdate.ts`), server downloads (`TakesServersFromT3`
  in `pinnedRuntime.ts`, the SSH script in `packages/ssh`), `t3 update/install/triage/feedback`, the feedback tool, local voices (`LocalSpeechSynthesis.layerOff`), the star prompt, links to their site and their
  phone app. Copied chat and prompt links open in Freefall itself (`configuredHostedAppUrl`). Look for new ones after a merge: `git grep -nE "t3\.codes|pingdotgg"`.
- **Newer T3 Code:** merge its release tag here and in `../web`, raise `KNOWN_MIGRATION` in `import.mjs`, run the tests.
- **Trying it without touching the real one:** `open -n --env FREEFALL_HOME=/tmp/x --env FREEFALL_PORT=3988 --env FREEFALL_PROFILE=/tmp/y --env FREEFALL_FIRST_IMPORT=everything Freefall.app`.
  Never start a server on a copy of `~/.t3` without going through `import.mjs`: it would carry on the chats that are running.

## Start screen and the theme Midnight

- The start screen is put into `index.html` while building (`apps/web/vite/freefallStart.ts` in the frontend tree): the F in three slabs on a field of dots. `assets/freefall/make_splash.py` cuts and draws the pictures.
- Themes: "Standard" is the plain one, "Midnight" (`src/freefall/midnight.ts` and `midnight.css`) stands where T3 Code has T3 Chat. `assets/freefall/make_midnight.py` draws the dots in the sidebar.
- A theme can bring a color for the dither glow with `--glow-color`; it counts as long as the owner has not picked one.

## On the phone

The link from Freefall's settings (port 3873, over Tailscale, only while Freefall is open) works with all plugins: the server passes
`/plugin-api`, `/plugin-files` and `/plugin-web` on to the plugin program (`apps/server/src/freefallPlugins.ts`), only for a device that may use the
terminal. The page is a phone app when it is opened from its icon on the
home screen: bar at the bottom, glass buttons, pages that slide, menus from the bottom. In a normal browser tab nothing of it shows, and T3 Code
has none of it. All of it lives in `apps/web/src/freefall/phone/` of ../web; `isPhoneApp.ts` decides. Write animations in `phone.css`
out in full: the build turns an `animation` without a name into `none`. The iOS 26.2 simulator crashes on this page with or without the phone
screens; test on 18.5.

## Alerts on the phone

`resources/freefall/alerts.mjs` in the plugin program decides and sends, `webPush.mjs` locks each alert for one phone (RFC 8291), and `tailscale.mjs` gets the https address that phones insist on, with
`tailscale serve`. It takes 443, 8443 or 10443, whichever no other program uses, and never changes another program's. Its window has three steps (Tailscale, the yes, the phone) and asks the program every 4 seconds, so each goes on by itself; the yes can also come from Tailscale's own settings page. `apps/server/src/freefallAlerts.ts` tells it when a chat is done or waits.
While somebody uses the app on the computer the phone stays quiet; an alert waits two minutes to see whether they left. State: `~/.freefall/alerts.json`.
On an iPhone only the icon on the home screen gets alerts, and it does not know Safari's sign-in. So its link has a key of its own (`/freefall-phone.webmanifest?token=`), which works once (`homeScreen.ts`).
Trying it without touching the real Tailscale: put a stand-in program in `FREEFALL_TAILSCALE`.

## Before anybody else gets it

T3 Tools' rules are in `TRADEMARK.md`: own name and icons, clearly unofficial, their license included. In the app that is done (Settings > System > About, `LICENSE.txt` next to the frontend, no `.well-known`).
Their logos, website, docs and phone apps are not in this repository.

## Quitting

One press of Cmd+Q closes Freefall (T3 Code wants it held). The default is changed in `packages/contracts/src/settings.ts` here, and for the
frontend by `freefallDefaultsPlugin` in its `vite.config.ts`. The setting itself is still there.
