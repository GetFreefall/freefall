import { createRouter, RouterHistory } from "@tanstack/react-router";

import { IS_PHONE_APP } from "./freefall/phone/isPhoneApp";
import { canSlidePages, phoneTransitions, startPhoneApp } from "./freefall/phone/phoneApp";
import { observeNavigationBlockers } from "./lib/navigationBlockers";
import { routeTree } from "./routeTree.gen";

export function getRouter(history: RouterHistory) {
  const router = createRouter({
    routeTree,
    history: observeNavigationBlockers(history),
    context: {},
    defaultPreload: "intent",
    ...(IS_PHONE_APP && canSlidePages() ? { defaultViewTransition: phoneTransitions } : {}),
  });
  if (IS_PHONE_APP) startPhoneApp(router);
  return router;
}

export type AppRouter = ReturnType<typeof getRouter>;

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}
