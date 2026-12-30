import { createFileRoute } from "@tanstack/react-router";

import { ImportSettings } from "../freefall/ImportSettings";

export const Route = createFileRoute("/_chat/settings/import")({
  component: ImportSettings,
});
