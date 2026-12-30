// Tells the plugin program when a chat has finished or needs the owner; it sends the alert to the
// owner's phone (apps/desktop/resources/freefall/alerts.mjs). Nothing goes anywhere else.
import type { OrchestrationV2DomainEvent, OrchestrationV2ThreadShell } from "@t3tools/contracts";
import { ThreadId } from "@t3tools/contracts";
import {
  projectThreadAwarenessV2,
  turnItemCanChangeUserWait,
} from "@t3tools/shared/agentAwareness";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import { HttpBody, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import * as ServerConfig from "./config.ts";
import * as ServerEnvironment from "./environment/ServerEnvironment.ts";
import { decodePluginHost } from "./freefallPluginHost.ts";
import * as ThreadManagement from "./orchestration-v2/ThreadManagementService.ts";
import { isSnoozed } from "./orchestration-v2/ThreadSettlementService.ts";
import * as ProjectService from "./project/ProjectService.ts";
import { forkParked } from "./serverActivation.ts";

/** An agent can go on right after it finished, and the owner may be looking: wait and look again. */
const SURE = "5 seconds";

const CAN_CHANGE = new Set<OrchestrationV2DomainEvent["type"]>([
  "run.created",
  "run.updated",
  "runtime-request.updated",
  "subagent.updated",
  "provider-thread.updated",
]);
export const mayNeedAlert = (event: OrchestrationV2DomainEvent) =>
  CAN_CHANGE.has(event.type) ||
  (event.type === "turn-item.updated" && turnItemCanChangeUserWait(event.payload));

const PHASES = ["completed", "failed", "waiting_for_approval", "waiting_for_input"] as const;
type AlertPhase = (typeof PHASES)[number];
export interface Alert {
  readonly phase: AlertPhase;
  /** One alert for each of these, however often the chat changes. */
  readonly key: string;
}

/** What is worth an alert in how a chat stands now, if anything. */
export function alertOf(
  thread: OrchestrationV2ThreadShell,
  environmentId: Parameters<typeof projectThreadAwarenessV2>[0]["environmentId"],
  startedAt: number,
): Alert | null {
  if (thread.archivedAt !== null) return null;
  const phase = projectThreadAwarenessV2({
    environmentId,
    project: { title: "" },
    thread,
  })?.phase;
  const found = PHASES.find((entry) => entry === phase);
  if (found === undefined) return null;
  if (found === "waiting_for_approval" || found === "waiting_for_input") {
    return { phase: found, key: `${found}:${thread.pendingRuntimeRequest?.id ?? "background"}` };
  }
  const at = thread.latestRunCompletedAt;
  // What ended before this start, the owner has heard of or will see.
  if (at == null || DateTime.toEpochMillis(at) <= startedAt) return null;
  const seen = thread.lastVisitedAt;
  if (seen != null && DateTime.toEpochMillis(seen) >= DateTime.toEpochMillis(at)) return null;
  if (isSnoozed(thread, DateTime.toEpochMillis(at))) return null;
  return { phase: found, key: `${found}:${thread.latestRunId}` };
}

const make = Effect.gen(function* () {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const projects = yield* ProjectService.ProjectService;
  const environment = yield* ServerEnvironment.ServerEnvironmentIdentity;
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const client = yield* HttpClient.HttpClient;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const startedAt = (yield* DateTime.now).epochMilliseconds;
  const looking = new Set<ThreadId>();
  const told = new Map<ThreadId, string>();

  const tell = Effect.fn("FreefallAlerts.tell")(
    function* (message: object) {
      const host = yield* files
        .readFileString(path.join(baseDir, "plugin-host.json"))
        .pipe(Effect.flatMap(decodePluginHost));
      yield* HttpClientRequest.post(`http://127.0.0.1:${host.port}/api/alerts/chat`).pipe(
        HttpClientRequest.setHeader("x-freefall-key", host.key),
        HttpClientRequest.setBody(HttpBody.jsonUnsafe(message)),
        client.execute,
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.timeout("30 seconds"),
      );
      // The plugin program may just be starting again.
    },
    Effect.scoped,
    Effect.retry({ times: 3, schedule: Schedule.spaced("10 seconds") }),
  );

  const look = Effect.fn("FreefallAlerts.look")(function* (threadId: ThreadId) {
    const thread = yield* threads.getThreadShell(threadId);
    if (thread === null) return;
    const environmentId = yield* environment.getEnvironmentId;
    const alert = alertOf(thread, environmentId, startedAt);
    if (alert === null || told.get(threadId) === alert.key) return;
    told.set(threadId, alert.key);
    const project = yield* projects.getById(thread.projectId);
    yield* tell({
      phase: alert.phase,
      title: thread.title,
      project: Option.match(project, {
        onNone: () => "",
        // A chat without a project has a folder of its own there, with a name nobody chose.
        onSome: ({ title, workspaceRoot }) =>
          workspaceRoot.startsWith(path.join(baseDir, "scratch")) ? "" : title,
      }),
      environmentId,
      threadId,
    });
  });

  yield* forkParked(
    Stream.runForEach(threads.streamDomainEvents, (event) => {
      const { threadId } = event;
      if (!mayNeedAlert(event) || looking.has(threadId)) return Effect.void;
      looking.add(threadId);
      return Effect.sleep(SURE).pipe(
        Effect.andThen(Effect.sync(() => looking.delete(threadId))),
        Effect.andThen(look(threadId)),
        Effect.catchCause((cause) =>
          Effect.logDebug("An alert for the phone did not go out", { cause: Cause.pretty(cause) }),
        ),
        Effect.forkScoped,
      );
    }),
  );
});

export const layer = Layer.effectDiscard(make);
