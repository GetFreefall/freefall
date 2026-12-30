import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as AnalyticsService from "./AnalyticsService.ts";

// The layer is provided without an HTTP client or a file system: it has nothing to send or keep with.
it.effect("counts nothing and sends nothing", () =>
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService.AnalyticsService;
    assert.isFalse(yield* analytics.record("feature.used", { feature: "terminal.open" }));
    yield* analytics.recordOwners([{ source: "device", ownerId: "someone" }], "client");
    yield* analytics.flush;
  }).pipe(Effect.provide(AnalyticsService.layer)),
);
