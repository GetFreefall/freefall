// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch-in-effect -- Stands in for the plugin program and for a browser.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { AuthOrchestrationReadScope, AuthTerminalOperateScope } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";

import * as EnvironmentAuth from "./auth/EnvironmentAuth.ts";
import * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import * as ServerConfig from "./config.ts";
import * as ServerEnvironment from "./environment/ServerEnvironment.ts";
import * as FreefallPlugins from "./freefallPlugins.ts";
import * as SqlitePersistence from "./persistence/Sqlite.ts";
import * as ManagedPolicy from "./policy/ManagedPolicy.ts";

const layerAuth = EnvironmentAuth.layer.pipe(
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provide(SqlitePersistence.layerMemory),
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ServerEnvironment.layerIdentity),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "freefall-plugins-" })),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

it.live("lets a signed-in browser reach the plugins, and nobody else", () =>
  Effect.gen(function* () {
    const asked: string[] = [];
    const program = yield* Effect.acquireRelease(
      Effect.promise(
        () =>
          new Promise<NodeHttp.Server>((resolve) => {
            const server = NodeHttp.createServer((request, response) => {
              asked.push(`${request.method} ${request.url} ${request.headers["x-freefall-key"]}`);
              response.writeHead(200, { "Content-Type": "text/javascript", "Set-Cookie": "a=b" });
              if (request.method === "POST") request.pipe(response);
              else response.end("export {}");
            });
            server.listen(0, "127.0.0.1", () => resolve(server));
          }),
      ),
      (server) => Effect.sync(() => server.close()),
    );
    const services = yield* Layer.build(
      HttpRouter.serve(FreefallPlugins.layer, { disableListenLog: true }).pipe(
        // The test server brings a client that only asks itself.
        Layer.provide(FetchHttpClient.layer),
        Layer.provideMerge(NodeHttpServer.layerTest),
        Layer.provideMerge(layerAuth),
      ),
    );
    const auth = Context.get(services, EnvironmentAuth.EnvironmentAuth);
    const { baseDir } = Context.get(services, ServerConfig.ServerConfig);
    const origin = HttpServer.formatAddress(
      Context.get(services, HttpServer.HttpServer).address,
    ).replace("0.0.0.0", "127.0.0.1");
    const ticketFor = (
      scope: typeof AuthTerminalOperateScope | typeof AuthOrchestrationReadScope,
    ) =>
      Effect.gen(function* () {
        const session = yield* auth.issueSession({ scopes: [scope] });
        const { ticket } = yield* auth.issueWebSocketTicket(session, { use: "media" });
        return encodeURIComponent(Redacted.value(ticket));
      });
    const ask = (path: string, init?: RequestInit) =>
      Effect.promise(async () => {
        const answer = await fetch(`${origin}${path}`, init);
        return { status: answer.status, headers: answer.headers, text: await answer.text() };
      });
    const owner = `wsTicket=${yield* ticketFor(AuthTerminalOperateScope)}`;
    const guest = `wsTicket=${yield* ticketFor(AuthOrchestrationReadScope)}`;

    expect((yield* ask(`/plugin-api/plugins?${owner}`)).status).toBe(502);
    const { port } = program.address() as { port: number };
    NodeFS.writeFileSync(
      NodePath.join(baseDir, "plugin-host.json"),
      JSON.stringify({ port, key: "secret", pid: 1 }),
    );

    expect((yield* ask("/plugin-api/plugins")).status).toBe(401);
    expect((yield* ask(`/plugin-api/plugins?${guest}`)).status).toBe(403);
    const elsewhere = { headers: { "sec-fetch-site": "cross-site" } };
    expect((yield* ask(`/plugin-api/plugins?${owner}`, elsewhere)).status).toBe(403);
    expect((yield* ask(`/plugin-api/switch?${owner}`, { method: "POST" })).status).toBe(403);
    expect(asked).toEqual([]);

    const file = yield* ask(`/plugin-files/one/main.js?${owner}`);
    expect([file.status, file.text]).toEqual([200, "export {}"]);
    expect(file.headers.get("content-type")).toContain("text/javascript");
    expect(file.headers.get("set-cookie")).toBeNull();
    const post = { method: "POST", body: "hello", headers: { origin } };
    expect((yield* ask(`/plugin-web/one/words/add?${owner}`, post)).text).toBe("hello");
    // The ticket is for this server only.
    expect(asked).toEqual(["GET /files/one/main.js secret", "POST /web/one/words/add secret"]);
  }).pipe(Effect.scoped),
);
