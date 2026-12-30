import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as NpmRelease from "./npmRelease.ts";

it.effect("asks nobody for newer versions", () =>
  Effect.gen(function* () {
    const releases = yield* NpmRelease.NpmRelease;
    assert.isNull(yield* releases.get({ spec: "latest" }));
  }).pipe(Effect.provide(NpmRelease.layer)),
);
