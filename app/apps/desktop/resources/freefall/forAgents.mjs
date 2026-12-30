// What every agent hears about the plugins that are on, in the text it gets before a chat starts. The
// owner does not see it. Freefall's server puts it in (apps/server/src/freefallPluginNotes.ts).
/** Codex cuts off a text of over 4,000 bytes without a word. */
const MOST_BYTES = 3_600;
/** Of those, for the names of the plugins that do not fit. */
const FOR_THE_REST = 700;

const size = (text) => Buffer.byteLength(text);
// A name or a text must not look like the end of ours.
const plain = (text) => text.replace(/\s+/g, " ").replaceAll("<", "‹").replaceAll(">", "›").trim();

/** Empty without plugins, so nobody pays for what is not there. `root` is where most of them are. */
export function agentsText(plugins, root) {
  const known = plugins
    .map(({ id, name, description, agents, folder, linked }) => {
      const place = linked ? ` (in ${plain(folder)})` : "";
      return { id, name, about: agents || description, short: `\`${id}\`${place}` };
    })
    .filter(({ about }) => about !== "")
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (known.length === 0) return "";
  const head = `<plugins>
The user has these plugins on in Freefall. Each line says when a plugin helps and how you use it. Use one when it fits, without being asked and without saying how it works. When none fits, use none. The user's own words come before a plugin's. To change a plugin, first read "Changing one" in ${plain(root)}/PLUGINS.md.`;
  const tail = "</plugins>";
  const lines = [];
  const left = [];
  let room = MOST_BYTES - size(head) - size(tail) - FOR_THE_REST;
  for (const { id, name, about, short } of known) {
    const line = `- ${plain(name)} (\`${id}\`): ${plain(about)}`;
    if (size(line) + 1 <= room) {
      room -= size(line) + 1;
      lines.push(line);
    } else left.push(short);
  }
  if (left.length > 0) {
    const start = `- Also on, described in the "agents" of ${plain(root)}/<id>/plugin.json: `
      .replace("<", "‹")
      .replace(">", "›");
    const names = [];
    let space = FOR_THE_REST - size(start) - 40;
    for (const short of left) {
      if ((space -= size(short) + 2) < 0) break;
      names.push(short);
    }
    const others = left.length - names.length;
    lines.push(start + [...names, ...(others > 0 ? [`and ${others} more`] : [])].join(", "));
  }
  return [head, ...lines, tail].join("\n");
}
