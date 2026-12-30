// Plugins for a browser, such as the one on a phone. In the app itself the window asks the plugin
// program directly (apps/desktop/src/app/FreefallPluginRequests.ts).
import { AuthTerminalOperateScope } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import {
  HttpClient,
  HttpClientRequest,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import { authenticateMediaRequest } from "./auth/http.ts";
import * as ServerConfig from "./config.ts";
import { decodePluginHost } from "./freefallPluginHost.ts";
import { requestUrl } from "./requestUrl.ts";

const KEPT_HEADERS = ["content-type", "cache-control", "x-content-type-options"] as const;

const refuse = (status: number, error: string) =>
  HttpServerResponse.jsonUnsafe({ error }, { status, headers: { "cache-control": "no-store" } });

/** Another website open on the same phone must not be able to ask with the owner's cookie. */
function isOwnPage({ headers, method }: HttpServerRequest.HttpServerRequest): boolean {
  const site = headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin") return false;
  if (method === "GET") return true;
  // Over plain http a browser leaves out Sec-Fetch-Site, but a POST always has Origin.
  const { origin = "" } = headers;
  return URL.canParse(origin) && new URL(origin).host === headers.host;
}

const handler = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const url = Option.getOrUndefined(requestUrl(request));
  if (url === undefined) return refuse(400, "Bad request");
  if ((request.method !== "GET" && request.method !== "POST") || !isOwnPage(request)) {
    return refuse(403, "Not allowed");
  }
  // Plugins run with all rights of the app, so only for who may use its terminal: no guests.
  yield* authenticateMediaRequest(AuthTerminalOperateScope);

  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const host = yield* files
    .readFileString(path.join(baseDir, "plugin-host.json"))
    .pipe(Effect.flatMap(decodePluginHost), Effect.option);
  if (Option.isNone(host)) return refuse(502, "Freefall is not open on this machine");

  // A ticket to sign in with goes no further than here.
  url.searchParams.delete("wsTicket");
  const type = request.headers["content-type"];
  const target = `http://127.0.0.1:${host.value.port}${url.pathname.replace("/plugin-", "/")}${url.search}`;
  const asked = HttpClientRequest.make(request.method)(target).pipe(
    HttpClientRequest.setHeader("x-freefall-key", host.value.key),
    request.method === "GET"
      ? (self) => self
      : HttpClientRequest.bodyStream(request.stream, { contentType: type }),
  );
  const client = HttpClient.withScope(yield* HttpClient.HttpClient);
  const answer = yield* client.execute(asked).pipe(Effect.option);
  if (Option.isNone(answer)) return refuse(502, "Freefall's plugin program does not answer");
  const { headers, status, stream } = answer.value;
  if (status === 204) return HttpServerResponse.empty({ status });
  return HttpServerResponse.stream(stream, {
    status,
    headers: Object.fromEntries(
      KEPT_HEADERS.flatMap((name) => (headers[name] === undefined ? [] : [[name, headers[name]]])),
    ),
  });
});

const TOKEN = /^[\w.~-]{4,512}$/;
/**
 * The page's manifest for a phone that puts Freefall on its home screen. The icon there starts
 * without the sign-in of the browser, so the link it opens has its own key, for one use.
 */
const phoneManifest = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const token = Option.getOrUndefined(requestUrl(request))?.searchParams.get("token") ?? "";
  if (!TOKEN.test(token)) return refuse(400, "Bad request");
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { staticDir } = yield* ServerConfig.ServerConfig;
  if (staticDir === undefined) return refuse(404, "Nothing here");
  const text = yield* files.readFileString(path.join(staticDir, "manifest.webmanifest"));
  return HttpServerResponse.text(
    text.replace(/"start_url":\s*"[^"]*"/, `"start_url": "/pair?token=${token}"`),
    { headers: { "cache-control": "no-store" }, contentType: "application/manifest+json" },
  );
}).pipe(Effect.orElseSucceed(() => refuse(404, "Nothing here")));

export const layer = Layer.mergeAll(
  HttpRouter.add("GET", "/freefall-phone.webmanifest", phoneManifest),
  HttpRouter.add("*", "/plugin-api/*", handler),
  HttpRouter.add("*", "/plugin-files/*", handler),
  HttpRouter.add("*", "/plugin-web/*", handler),
);
