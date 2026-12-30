/**
 * Our app says its own name wherever the original says its own. The frontend has the same words in
 * apps/web/vite/freefallName.ts: the titles of tools have to match. A mention of the original itself
 * uses a hard space, so it stays.
 */
export const freefallName = (text: string): string =>
  text
    .replaceAll("T3 Code", "Freefall")
    .replaceAll("T3-Code", "Freefall")
    .replace(
      /\bT3(?= (?:threads?|tools?|[Ss]ervers?|home|process|[Dd]esktop|project|environments?|operations|stops|requests|could not)\b)/g,
      "Freefall",
    );

// ChatGPT decides by this name which models it lists, so for ChatGPT it is still the original's.
const FOR_CHATGPT = /(CODEX_CLIENT_NAME = |agent_name_hint: )"Freefall"/g;

/** For the server: its texts reach the owner through the agents and the errors. */
export const freefallNamePlugin = {
  name: "freefall-name",
  transform(code: string, id: string) {
    if (!/\/(?:apps|packages)\/[^/]+\/src\/.*\.ts$/.test(id.replaceAll("\\", "/"))) return;
    const named = freefallName(code).replace(FOR_CHATGPT, '$1"T3 Code"');
    return named === code ? undefined : { code: named, map: null };
  },
};

/**
 * Only for a file of translations, where "T3" is never the name of a variable. The other languages put it
 * anywhere in the sentence. T3's own services keep their name.
 */
export const freefallTranslation = (text: string): string =>
  freefallName(text).replace(
    /\bT3\b(?![ \u00a0-](?:Connect|Chat|Code|Tools|INSIGHT|[Ff]eedback|[Tt]eam))/g,
    "Freefall",
  );
export const isTranslation = (id: string): boolean => /[\\/]i18n[\\/]translations[\\/]/.test(id);
