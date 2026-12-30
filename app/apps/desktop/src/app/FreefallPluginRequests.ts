// oxlint-disable effecttsgo/node-builtin-import -- One small file, read for each request.
import * as NodeFS from "node:fs";

import * as Electron from "electron";

const HOST_PATH = /^\/(plugin-api|plugin-files|plugin-web)\//;
const KEY_HEADER = "x-freefall-key";

let readyFile: string | undefined;
/** The file where the plugin program says how to reach it. */
export const answerFrom = (file: string) => {
  readyFile = file;
};

/** Port and key change with every start of the host, and a request is rare enough to look again. */
function readHost(): { readonly port: number; readonly key: string } | undefined {
  if (readyFile === undefined) return;
  try {
    const { port, key } = JSON.parse(NodeFS.readFileSync(readyFile, "utf8"));
    return typeof port === "number" && typeof key === "string" ? { port, key } : undefined;
  } catch {
    return;
  }
}

const offline = () =>
  Response.json({ error: "Freefall's plugin program does not answer" }, { status: 502 });

/** Answers the page's plugin requests; anything else is undefined and served as usual. */
export function answerPluginRequest(request: Request): Promise<Response> | undefined {
  const url = new URL(request.url);
  const [, area] = HOST_PATH.exec(url.pathname) ?? [];
  if (area === undefined) return;
  const host = readHost();
  if (host === undefined) return Promise.resolve(offline());
  const path = url.pathname.replace(HOST_PATH, `/${area.slice("plugin-".length)}/`);
  return (async () => {
    try {
      // Bytes, not text: it can be a plugin file.
      const body = request.method === "POST" ? await request.arrayBuffer() : undefined;
      const type = body === undefined ? null : request.headers.get("content-type");
      return await Electron.net.fetch(`http://127.0.0.1:${host.port}${path}${url.search}`, {
        method: request.method,
        headers: { [KEY_HEADER]: host.key, ...(type === null ? {} : { "content-type": type }) },
        ...(body === undefined ? {} : { body }),
        credentials: "omit",
        cache: "no-store",
      });
    } catch {
      return offline();
    }
  })();
}
