import * as NodeOS from "node:os";

import type * as DesktopEnvironment from "./DesktopEnvironment.ts";

/** Where T3 Code keeps its chats. Only read. */
export const T3_HOME = process.env.FREEFALL_T3_HOME ?? `${NodeOS.homedir()}/.t3`;
/** A file of resources/freefall, also in the source tree. */
export const resourcePath = (
  environment: DesktopEnvironment.DesktopEnvironment["Service"],
  name: string,
) =>
  environment.path.join(
    environment.isPackaged
      ? environment.path.join(environment.resourcesPath, "freefall")
      : environment.path.join(environment.appRoot, "apps/desktop/resources/freefall"),
    name,
  );
