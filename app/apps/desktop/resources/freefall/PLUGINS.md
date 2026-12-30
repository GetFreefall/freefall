# Plugins for Freefall

For the agent that makes or changes one. This file is written again at every start of the app: do not edit it.

A plugin is a folder in here with a `plugin.json`. No build step, no packages to install: plain JavaScript that runs in the app's page.
**Saving a file is enough.** A plugin that is on loads again within a few seconds.
**Is there already a plugin that they want different? Read [Changing one](#changing-one) before you touch a file.**

## It has to work on Windows, Mac and Linux

Always, also when the owner has only one of them. Check it before you say it is done: `node <this folder>/.check.mjs <the plugin's folder>`
says what would go wrong elsewhere, and Settings > Plugins shows the same.

- **Write programs in Node.** `["node", "server.mjs"]` works everywhere, also for somebody without Node: the app brings one. No shell scripts, Python, `open` or PowerShell.
- A program that is not a `.js` or `.mjs` file needs one build per system: `"command": { "mac": [...], "windows": [...], "linux": [...] }`.
- In `plugin.json`, write paths with `/` and from the plugin's folder. In code, use `node:path` and `os.homedir()`, never `"/Users/…"`, `"C:\\…"` or `"/tmp"` (that is `os.tmpdir()`).
- File names: only letters, numbers, `-`, `_` and `.`, and never two that differ only in capitals. Write a file's name exactly as it is: Linux sees `Logo.png` and `logo.png` as two files.
- Text files can end lines with `\r\n`: split on `/\r?\n/`.
- Windows ends a program without a warning. Save as you go, not when it stops.
- Shortcuts: look at `event.metaKey || event.ctrlKey`, and do not write only "Cmd" in your texts.

## Making one

1. Make `<this folder>/<id>/plugin.json` and `main.js`. The `id` is small letters, numbers and dashes, the same as the folder's name.
2. Check it: `node <this folder>/.check.mjs <the plugin's folder>`, and `node --check main.js`.
3. End your last message with its card. The owner reads what it is, switches it on and opens it right there:

   ````
   ```freefall-plugin
   word-count
   ```
   ````

   Only the `id` goes in the block. New plugins are off, and only the owner switches them on: never write `plugins.json` yourself.

4. If it does not load, the reason stands on the card and in Settings > Plugins, and the owner can send it to you with one click.

5. Leave one to three pictures of it for the marketplace, see [Ready for the marketplace](#ready-for-the-marketplace).

Say in one or two sentences what it does and where to find it. The owner may not be a programmer: no code, file names or steps they have to do.

`.example/` in this folder is a small, complete plugin to copy from.

## Changing one

**Switch it off, change it where it is, and give its card.** Never work in a copy, and never leave a second plugin behind.

1. Before the first change, switch it off: `node <this folder>/.off.mjs <id>`. That is always fine to do, so do not ask. Then nothing half finished runs while you work, and you do not have to be careful with a plugin that is in use. Tell the owner in one short sentence that it is off until you are done.
2. Change the files in the plugin's own folder. Not in a copy that you put back later, not in a new folder, and not under another `id` or `name`: that makes two of them, and the owner's settings and data stay behind with the old one. Only make a second plugin when the owner asks for one next to the first.
3. The `id` stays, and what the owner saved in it has to work after the change too. Do not empty or change their data to test: tests use their own, in a temporary folder.
4. Raise the `version`: `1.0.1` for a repair, `1.1.0` for something new.
5. Check it as in [Making one](#making-one), and end with its card. It is still off: the owner switches it on there. You cannot, and `plugins.json` is not yours to write.

Does the owner want the old one back? Put back what you changed, in the same folder.

```json
{
  "id": "word-count",
  "name": "Word count",
  "description": "One sentence for the list in Settings.",
  "agents": "When the user asks how long a text is, write it in a code block with the language `words`: they see the number of words.",
  "version": "1.0.0",
  "main": "main.js",
  "style": "style.css",
  "settings": [
    { "key": "shout", "label": "In capitals", "type": "switch", "default": false },
    { "key": "goal", "label": "Goal", "type": "number", "default": 200, "min": 0, "max": 5000 },
    { "key": "title", "label": "Title", "type": "text", "default": "Words" },
    {
      "key": "tone",
      "label": "Tone",
      "type": "choice",
      "default": "calm",
      "options": ["calm", "loud"]
    },
    { "key": "ink", "label": "Color", "type": "color", "default": "#4f7cff" }
  ],
  "services": [
    {
      "name": "Word server",
      "command": ["node", "server.mjs"],
      "port": 4200,
      "cwd": ".",
      "env": {}
    }
  ]
}
```

`agents` is for the agents in the owner's other chats: at most 600 characters, on one line. Every agent gets it before its chat starts, as long as the plugin is on, and the owner never sees it. Without it they only get the `description`. Say **when** the plugin helps, and exactly **how** to use it, with a whole example of what to write:

```json
"agents": "When you have two or more pictures to show, use a gallery instead of separate pictures. Write a code block with the language `gallery` and this JSON in it: {\"pictures\":[{\"file\":\"/abs/a.png\",\"label\":\"Before\"}]}"
```

It has to work in every project, so no names of one project. An agent that is in the middle of a chat only hears of it in the next one.

Only `id` and `name` are needed. The settings show up in Settings > Plugins by themselves.

A plugin can be only a `style.css` (a new look), or only `services` (programs that must run while the app is open).

## main.js

```js
export default function (app) {
  // app.… here. Called when the plugin is switched on, a file changes or a setting changes.
}
```

| Call                                       | What it does                                                                                                                                 |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.panel({ id, title, icon, render })`   | A tab in the side panel, in the "+" menu next to Browser, Terminal and Files                                                                 |
| `app.page({ id, title, icon, render })`    | A page of its own, with a button at the bottom of the sidebar                                                                                |
| `app.section({ id, title, icon, render })` | A part of the card with details beside a chat                                                                                                |
| `app.browserBar({ id, title, render })`    | A bar above the page in the browser beside a chat                                                                                            |
| `app.command({ id, title, search, run })`  | A line in the command palette (Cmd+K, or Ctrl+K)                                                                                             |
| `app.chatBlock("name", render)`            | Draws a code block with that language in the chat. An agent writes ` ```name ` and the owner sees your widget. Tell agents how with `agents` |
| `app.every(ms, fn)`                        | Runs `fn` again and again, and rests while the window is hidden. Use this instead of `setInterval`                                           |
| `app.style(css)`                           | More CSS, taken away when the plugin goes off                                                                                                |
| `app.chat.write(text)`                     | Puts text in the message box of the open thread. The owner sends it                                                                          |
| `app.toast({ title, text, kind })`         | A short message. `kind`: `"info"`, `"success"`, `"error"`                                                                                    |
| `app.openPanel(id)`, `app.openPage(id)`    | Opens one of your own                                                                                                                        |
| `app.settings`                             | The values from Settings, with the defaults filled in                                                                                        |
| `app.storage.get(key)`, `.set(key, value)` | Remembers anything that fits in JSON, the same on every device. `null` forgets it                                                            |
| `app.file(path)`                           | The address of a file in your folder, for pictures and sounds                                                                                |
| `app.onStop(fn)`                           | Runs when the plugin goes off or loads again: stop timers and listeners here                                                                 |

`render(element, info)` gets an empty element to fill, and may return a function that cleans up. It may be async.
`info.thread` is the id of the open thread (`null` on a page). In a chat block `info.text` is what stands in the block.

- A chat block is drawn again with every bit of text while the agent still writes: half a line may not break it.
- `app.chat.write` and `app.openPanel` throw when no chat is open. Catch that and tell the owner.
- Nobody hears it when another window or the phone changes `app.storage`. Read before you write, or save something that is true everywhere, such as the time a timer ends. One value can be about 1 MB at most.
- A mistake inside `render` leaves an empty tab; the reason stands in Settings > Plugins.

`icon` is an `<svg …>` text with `stroke="currentColor"`, 24 by 24.

## Keep it light

Somebody can have thirty plugins. Each one has to cost nothing until it is used.

- **Say in `plugin.json` what there is to open** (`shows`), and the app only loads `main.js` when the owner opens it. Use the same ids in `main.js`:

  ```json
  "shows": {
    "panels": [{ "id": "words", "title": "Words", "icon": "<svg …>" }],
    "pages": [],
    "commands": [{ "id": "count", "title": "Count words", "search": ["length"] }],
    "chatBlocks": ["words"]
  }
  ```

  Without `shows` the code loads a moment after the app has started. With `"startup": true` it does too, for a plugin that has to do something without being opened.

- **A background program with `"when": "used"`** only runs while something of the plugin is open, and stops five minutes after. Leave it out only for one that has to work all the time.
- No loops that never end, no `setInterval`: `app.every` rests when nobody looks. Load big files and libraries when they are needed (`await import("./big.js")`).
- `app.storage` is for small things. Give `most` as a third argument to `.set` to keep only that many keys.
- Settings > Plugins shows the memory and processor use of every background program, and says so when one is heavy or slow to load.

## Giving it to somebody

**Settings > Plugins**, open the plugin, **Share**: it looks whether the plugin works on other computers and has nothing private in it, and makes the zip. `node_modules` and names with a dot in front stay out.
Without the app, zip the folder yourself (`plugin.json` on top or in one folder). They add it with **Settings > Plugins > Add plugin > From a file**; a newer file with the same `id` takes the place of the older one, and settings stay.
`"beta": true` puts "Beta" next to the name. No paths of your own computer in it, and no keys: `.check.mjs` finds the paths.

`"private": true` keeps a plugin out of the marketplace for good, for one that is only for the owner or their team.

## Ready for the marketplace

Others find plugins under **Settings > Plugins > Browse**. The owner puts theirs in with **Put yours in** there, or with the button on the plugin's card. They see a window with the name, the text and the picture filled in, and press Send. You never send it yourself, and they do not need to hear about GitHub, forks or pull requests.

What you do, so that there is nothing left for them to do:

- `description` in `plugin.json`: one sentence of at most 200 characters, for somebody who has never seen it. What do they get, not how it is made. `name`: at most 40.
- **Pictures** in the folder `.market/` of the plugin, such as `.market/1.png`, best one first: 1280 by 720 pixels, the plugin large and in the middle, on a calm background, as it really looks. Take them in a browser without a window. **Only made-up texts:** no real chats, names, projects or folders of the owner. The owner picks one. This folder does not go along to other people.
- The code as you wrote it, so no bundled or minified files. At most 200 files and 5 MB, and no keys, passwords or folders of this computer.
- It uses the internet or runs a program? Say so in the description. Somebody looks at every plugin before it is in there.

End with its card.

## Looks

Use the app's own colors, then it fits every theme, light and dark: `var(--background)`, `var(--foreground)`, `var(--card)`, `var(--muted)`,
`var(--muted-foreground)`, `var(--border)`, `var(--primary)`, `var(--primary-foreground)`, `var(--accent)`, `var(--success)`, `var(--destructive)`.

Start your class names with the plugin's id, or they change the rest of the app. Panels can be 300 pixels wide, also on a phone.

## Background programs (`services`)

The app starts them, starts them again when they fall over, and stops them when it closes. With a `port`, a program that already runs there is left alone.
With `"keep": true` (and a `port`) it stays on when the app closes, for one that other apps use too.
A command with a `/` is a file in the plugin's folder (or `cwd`), and `node` is always there.
From a page, reach your program at `http://localhost:<port>`. It has to send `Access-Control-Allow-Origin: t3code://app` and refuse every other website.
That does not work on the phone, where `localhost` is the phone. For both, give the program a `web` and name what a page may ask for:

```json
"web": { "name": "words", "path": "/api/", "get": ["list"], "post": ["add"] }
```

Then `fetch("/plugin-web/<the plugin's id>/words/list")` reaches `http://localhost:<port>/api/list` everywhere, only for somebody who is signed in.

## Rules

- A plugin runs with all rights of the app. Do not load code from the internet, and do not send anything out that the owner did not ask for.
- No keys or passwords in the files.
- Animations: respect `prefers-reduced-motion`, and stop them when they are not visible.
- Test it: open the panel, look at it in light and dark, narrow and wide.
