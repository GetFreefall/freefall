/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useStore } from "zustand";

import { IS_FREEFALL } from "./mode";
import {
  NOTHING,
  type PluginOverview,
  pluginStore,
  type PluginSetting,
  settingsOf,
  type SettingValue,
} from "./pluginApi";

export interface BuiltIn {
  readonly id: "glow" | "faces" | "prompts" | "frames" | "maker" | "alerts";
  readonly name: string;
  readonly description: string;
  readonly settings: readonly PluginSetting[];
  /** Has no switch. */
  readonly always?: boolean;
}

/** The glow as it comes. While it is not changed, a theme may bring its own: `--glow-color`. */
export const GLOW_COLOR = "#2f55e0";

/** Parts of the app that are switched and set in Settings > Plugins like any other plugin. */
export const BUILT_IN: readonly BuiltIn[] = [
  {
    id: "glow",
    name: "Dither glow",
    description: "A glow of little dots behind the message box.",
    settings: [
      { key: "color", label: "Color", type: "color", default: GLOW_COLOR },
      {
        key: "size",
        label: "Size",
        type: "choice",
        default: "normal",
        options: [
          { value: "small", label: "Small" },
          { value: "normal", label: "Normal" },
          { value: "big", label: "Big" },
        ],
      },
      { key: "strength", label: "Strength", type: "number", default: 100, min: 20, max: 150 },
      {
        key: "moves",
        label: "Moves",
        type: "choice",
        default: "always",
        options: [
          { value: "working", label: "While the agent works" },
          { value: "always", label: "Always" },
          { value: "never", label: "Never" },
        ],
      },
    ],
  },
  {
    id: "faces",
    name: "Chat faces",
    description: "Every chat has its own little face in the sidebar, which shows how it is doing.",
    settings: [
      {
        key: "size",
        label: "Size",
        type: "choice",
        default: "normal",
        options: [
          { value: "small", label: "Small" },
          { value: "normal", label: "Normal" },
          { value: "big", label: "Big" },
        ],
      },
      { key: "moves", label: "Faces move", type: "switch", default: true },
    ],
  },
  {
    id: "prompts",
    name: "Prompt shelf",
    description: "Your best prompts, one click away in the message box, with blanks to fill in.",
    settings: [],
  },
  {
    id: "frames",
    name: "Video frames",
    description:
      "Point at a video in a chat and click Use a frame: draw on it and put it in your message.",
    settings: [],
  },
  {
    id: "maker",
    name: "Plugin maker",
    description:
      "Say what you want, and an agent builds it. Use it above: Add plugin > Make one with an agent.",
    settings: [],
    always: true,
  },
  {
    id: "alerts",
    name: "Phone alerts",
    description: "Your phone tells you when a chat is done or needs you.",
    settings: [
      {
        key: "always",
        label: "Also while I use the computer",
        type: "switch",
        default: false,
      },
    ],
  },
];

export const builtInOn = (id: BuiltIn["id"], overview: PluginOverview) => overview.on[id] !== false;

export const useBuiltInOn = (id: BuiltIn["id"]) =>
  useStore(pluginStore, ({ overview }) => IS_FREEFALL && builtInOn(id, overview));

export function useBuiltInSettings(id: BuiltIn["id"]): Record<string, SettingValue | undefined> {
  const values = useStore(pluginStore, ({ overview }) => overview.values[id]);
  const settings = BUILT_IN.find((entry) => entry.id === id)?.settings ?? [];
  return settingsOf(id, settings, {
    ...NOTHING,
    values: values ? { [id]: values } : {},
  });
}
