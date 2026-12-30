/** The two that a general rule would get wrong. */
const WORDS: Readonly<Record<string, string>> = {
  "T3 system footprint": "Freefall's footprint",
  "t3 or t3/ produces t3/add-search": "me or me/ produces me/add-search",
};
const SPECIAL = new RegExp(Object.keys(WORDS).join("|"), "g");

/**
 * Our own app says its own name wherever the original says its own. The server has the same words in
 * scripts/lib/freefall-name.ts of its tree: the titles of tools have to match. A mention of the
 * original itself uses a hard space, so it stays.
 */
export const freefallName = (text: string): string =>
  text
    .replaceAll("T3 Code (Beta)", "Freefall")
    .replaceAll("T3 Code", "Freefall")
    .replaceAll("T3-Code", "Freefall")
    .replace(SPECIAL, (words) => WORDS[words] ?? words)
    // Not every "T3": in built code it can also be the name of a variable.
    .replace(
      /\bT3(?= (?:threads?|tools?|[Ss]ervers?|home|process|[Dd]esktop|project|environments?|operations|stops|requests|could not)\b)/g,
      "Freefall",
    )
    // German and Swedish write it as one word.
    .replace(/\bT3-(?!INSIGHT|Connect|Chat|Tools)(?=[A-Za-zÀ-ž]{3})/g, "Freefall-")
    // Cursor's new name; the old one stays beside it where it stands alone, not in sentences.
    .replace(/(["'`])Grok Build\1/g, "$1Grok Build (Cursor)$1");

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
