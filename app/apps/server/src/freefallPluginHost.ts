import * as Schema from "effect/Schema";

/** Written by the plugin program at each start, with a new key: <home>/plugin-host.json. */
const PluginHost = Schema.fromJsonString(Schema.Struct({ port: Schema.Int, key: Schema.String }));
export const decodePluginHost = Schema.decodeUnknownEffect(PluginHost);
