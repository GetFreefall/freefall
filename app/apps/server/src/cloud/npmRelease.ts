import type {
  ServerNpmRelease,
  ServerNpmReleaseError,
  ServerNpmReleaseInput,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** The original asks the npm registry for newer versions of `t3`. Freefall asks nobody. */
export class NpmRelease extends Context.Service<
  NpmRelease,
  {
    readonly get: (
      input: ServerNpmReleaseInput,
    ) => Effect.Effect<ServerNpmRelease | null, ServerNpmReleaseError>;
  }
>()("t3/cloud/npmRelease") {}

const get = Effect.fn("NpmRelease.get")(() => Effect.succeed(null));

export const layer = Layer.succeed(NpmRelease, NpmRelease.of({ get }));
