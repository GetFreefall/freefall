import type { SettingsPath } from "~/components/settings/settingsSearch";

/** Freefall's settings: a few places, and a place with more than one page shows those as tabs. */
export interface SettingsPlace {
  readonly name: string;
  /** The first one opens, and lends the place its icon. */
  readonly pages: readonly [SettingsPath, ...SettingsPath[]];
}

const PLACES: readonly (readonly SettingsPlace[])[] = [
  [
    { name: "General", pages: ["/settings/general"] },
    { name: "Appearance", pages: ["/settings/appearance"] },
    {
      name: "Keyboard & voice",
      pages: ["/settings/keybindings", "/settings/voice", "/settings/snap-shot"],
    },
  ],
  [
    {
      name: "Chats",
      pages: [
        "/settings/chat",
        "/settings/threads",
        "/settings/diffs",
        "/settings/import",
        "/settings/archived",
      ],
    },
    {
      name: "Projects",
      pages: ["/settings/projects", "/settings/source-control", "/settings/worktrees"],
    },
    {
      name: "Agents",
      pages: [
        "/settings/providers",
        "/settings/tools",
        "/settings/secrets",
        "/settings/browser",
        "/settings/devices",
        "/settings/scheduled-tasks",
      ],
    },
  ],
  [
    { name: "Plugins", pages: ["/settings/plugins"] },
    { name: "Sharing & access", pages: ["/settings/access", "/settings/connections"] },
    { name: "System", pages: ["/settings/maintenance", "/settings/labs", "/settings/about"] },
  ],
];

/** Shorter than on the page itself, where they stand alone. */
export const TAB_NAMES: Partial<Readonly<Record<SettingsPath, string>>> = {
  "/settings/keybindings": "Shortcuts",
  "/settings/chat": "Writing",
  "/settings/diffs": "Diffs",
  "/settings/import": "Import",
  "/settings/projects": "Your projects",
  "/settings/source-control": "Source control",
  "/settings/access": "Sharing",
  "/settings/connections": "Computers",
};

const DETAILS: Readonly<Record<string, SettingsPath>> = {
  "/settings/diagnostics": "/settings/maintenance",
  "/settings/open-source-licenses": "/settings/about",
};

/** Without the pages this computer has no use for. */
export function settingsPlaces(
  available: ReadonlySet<string>,
): readonly (readonly SettingsPlace[])[] {
  return PLACES.map((group) =>
    group.flatMap((place) => {
      const [first, ...rest] = place.pages.filter((page) => available.has(page));
      return first === undefined ? [] : [{ name: place.name, pages: [first, ...rest] as const }];
    }),
  );
}

export function placeOf(
  places: readonly (readonly SettingsPlace[])[],
  path: string,
): { readonly place: SettingsPlace; readonly page: SettingsPath } | null {
  const page = DETAILS[path] ?? path;
  for (const place of places.flat()) {
    const found = place.pages.find((entry) => entry === page);
    if (found) return { place, page: found };
  }
  return null;
}
