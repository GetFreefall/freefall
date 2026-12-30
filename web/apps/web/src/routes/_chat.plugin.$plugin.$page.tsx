import { createFileRoute } from "@tanstack/react-router";

import { PluginPage } from "../freefall/PluginPage";

export const Route = createFileRoute("/_chat/plugin/$plugin/$page")({
  component: PluginPage,
});
