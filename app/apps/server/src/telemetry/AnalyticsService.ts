/**
 * Freefall counts nothing and sends nothing about how it is used. The callers stay as upstream wrote
 * them, so a newer release still merges; what they report ends here.
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { TelemetryOwner } from "./Identify.ts";

export class AnalyticsService extends Context.Service<
  AnalyticsService,
  {
    /** Whether the event was queued to send. Always false here. */
    readonly record: (
      event: string,
      properties?: Readonly<Record<string, unknown>>,
      options?: { readonly anonymous?: boolean },
    ) => Effect.Effect<boolean>;

    readonly flush: Effect.Effect<void>;

    readonly recordOwners: (
      owners: ReadonlyArray<TelemetryOwner>,
      observedBy: "server" | "client",
    ) => Effect.Effect<void>;
  }
>()("t3/telemetry/AnalyticsService") {}

export const layer = Layer.succeed(
  AnalyticsService,
  AnalyticsService.of({
    // oxlint-disable-next-line effecttsgo/effect-fn-opportunity -- nothing happens here to trace
    record: () => Effect.succeed(false),
    flush: Effect.void,
    // oxlint-disable-next-line effecttsgo/effect-fn-opportunity -- nothing happens here to trace
    recordOwners: () => Effect.void,
  }),
);
