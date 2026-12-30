#!/usr/bin/env node
// Brings chats over from T3 Code. T3 Code's files are only ever read; it may keep running.
//   import.mjs everything --from ~/.t3 --to ~/.freefall     into an empty Freefall: chats, settings, attachments
//   import.mjs chats --from ~/.t3 --to ~/.freefall --request <file>   the chats named in the file ({roots:[...]})
// "chats" needs Freefall's own server stopped, because that keeps its chats in memory.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";

const DATABASE = "statev2.sqlite";
/** The newest database step this Freefall knows (apps/server/src/persistence). Raise it with every upstream merge. */
const KNOWN_MIGRATION = 164;
const RECORD = "imported.json";
/** The server looks for this once, so it never carries on work that belongs to T3 Code. */
export const MARKER = "just-imported";
const NOT_COPIED_SECRETS =
  /^(server-signing-key|asset-access-signing-key|mcp-oauth-signing-key|cloud-link|environment-uptime)/;
/** Logs, sign-ins, waiting work, and counts that the database keeps up to date itself. */
const SKIPPED_TABLES = new Set([
  "agent_feedback",
  "home_widgets",
  "orchestration_v2_events",
  "orchestration_v2_command_receipts",
  "orchestration_v2_effect_outbox",
  "orchestration_v2_legacy_imports",
  "orchestration_v2_projection_thread_item_counts",
  "orchestration_v2_projection_turn_item_counts",
  "orchestration_v2_projection_turn_item_ordinal_buckets",
  "orchestration_v2_thread_launch_workflows",
  "pending_settle_scripts",
  "scheduled_tasks",
  "workflow_steps",
]);

const stateOf = (home) => NodePath.join(home, "userdata");
const databaseOf = (home) => NodePath.join(stateOf(home), DATABASE);
const importFolder = (home) => NodePath.join(home, "import");
const quote = (name) => `"${name.replaceAll('"', '""')}"`;

function writeWhole(file, text) {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  const next = `${file}.${process.pid}.tmp`;
  NodeFS.writeFileSync(next, text, { mode: 0o600 });
  NodeFS.renameSync(next, file);
}

function readJson(file, fallback) {
  try {
    return JSON.parse(NodeFS.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

const openReadOnly = (file) => {
  const db = new NodeSqlite.DatabaseSync(file, { readOnly: true });
  db.exec("PRAGMA busy_timeout = 5000");
  return db;
};
const migrationOf = (db, schema = "main") =>
  db.prepare(`SELECT MAX(migration_id) AS id FROM ${schema}.effect_sql_migrations`).get().id ?? 0;

/** One entry for each chat; its helper chats count as part of it. */
function chatsOf(db) {
  return db
    .prepare(
      `WITH threads AS MATERIALIZED (
         SELECT thread_id, project_id, title, archived_at,
           COALESCE(json_extract(payload_json, '$.lineage.rootThreadId'), thread_id) AS root
         FROM orchestration_v2_projection_threads
         WHERE deleted_at IS NULL
       ), talk AS (
         SELECT threads.root AS root, MAX(messages.updated_at) AS last,
           SUM(threads.thread_id = threads.root AND messages.role = 'user') AS asked
         FROM threads JOIN orchestration_v2_projection_messages AS messages USING (thread_id)
         GROUP BY threads.root
       ), work AS (
         SELECT threads.root AS root, COUNT(*) AS running
         FROM threads JOIN orchestration_v2_projection_runs AS runs USING (thread_id)
         WHERE runs.status IN ('running', 'starting', 'waiting')
         GROUP BY threads.root
       ), helpers AS (
         SELECT root, COUNT(*) - 1 AS count FROM threads GROUP BY root
       )
       SELECT threads.thread_id AS id, threads.title, threads.archived_at IS NOT NULL AS archived,
         projects.project_id AS projectId, COALESCE(projects.title, 'No project') AS project,
         talk.last, COALESCE(talk.asked, 0) AS asked, COALESCE(work.running, 0) > 0 AS running,
         COALESCE(helpers.count, 0) AS helpers
       FROM threads
       JOIN talk ON talk.root = threads.thread_id
       LEFT JOIN work ON work.root = threads.thread_id
       LEFT JOIN helpers ON helpers.root = threads.thread_id
       LEFT JOIN projection_projects AS projects ON projects.project_id = threads.project_id
       ORDER BY talk.last DESC`,
    )
    .all();
}

/** What T3 Code has, next to what is already here. */
export function listChats(from, to) {
  if (!NodeFS.existsSync(databaseOf(from))) return { found: false, chats: [] };
  const theirs = openReadOnly(databaseOf(from));
  let ours;
  try {
    ours = NodeFS.existsSync(databaseOf(to)) ? openReadOnly(databaseOf(to)) : null;
    const here = new Map((ours ? chatsOf(ours) : []).map((chat) => [chat.id, chat]));
    const record = readJson(NodePath.join(importFolder(to), RECORD), { chats: {} }).chats;
    const chats = chatsOf(theirs).map((chat) => {
      const own = here.get(chat.id);
      const then = record[chat.id];
      const theirsMoved = own && chat.last !== own.last && chat.last !== then?.theirs;
      const oursMoved = own && own.last !== chat.last && own.last !== then?.ours;
      return {
        ...chat,
        archived: chat.archived === 1,
        running: chat.running === 1,
        state: !own ? "new" : !theirsMoved ? "same" : oursMoved ? "both" : "newer",
      };
    });
    return {
      found: true,
      chats,
      newerApp: ours !== null && migrationOf(theirs) > migrationOf(ours),
      workingHere: [...here.values()].filter((chat) => chat.running === 1).length,
    };
  } finally {
    theirs.close();
    ours?.close();
  }
}

/** On a Mac this takes no extra room: both names share the data until one of them changes. */
function cloneInto(source, target) {
  if (NodeFS.existsSync(target)) return;
  NodeFS.mkdirSync(NodePath.dirname(target), { recursive: true });
  NodeFS.cpSync(source, target, {
    recursive: true,
    preserveTimestamps: true,
    mode: NodeFS.constants.COPYFILE_FICLONE,
  });
}

/** `own` is what Freefall has now, as chatsOf() gives it. */
function remember(to, chats, own) {
  const file = NodePath.join(importFolder(to), RECORD);
  const record = readJson(file, { chats: {} });
  const here = new Map(own.map((chat) => [chat.id, chat.last]));
  for (const chat of chats)
    record.chats[chat.id] = { theirs: chat.last, ours: here.get(chat.id) ?? null };
  writeWhole(file, JSON.stringify(record));
}

/** Nothing that T3 Code still has to do may also happen here. */
function stopTheirWork(db) {
  db.exec(`
    DELETE FROM orchestration_v2_effect_outbox WHERE status NOT IN ('succeeded', 'cancelled', 'failed');
    UPDATE scheduled_tasks SET enabled = 0;
    DELETE FROM scheduled_task_webhook_pending;
    DELETE FROM workflow_waits;
    DELETE FROM workflow_triggers;
    DELETE FROM workflow_runs WHERE ended_at IS NULL;
    DELETE FROM auth_sessions;
    DELETE FROM auth_pairing_links;
    DELETE FROM auth_connect_devices;
    DELETE FROM peer_environment_links;
  `);
}

async function everything(from, to) {
  if (NodeFS.existsSync(databaseOf(to))) throw new Error("Freefall already has chats of its own");
  const source = stateOf(from);
  const target = stateOf(to);
  NodeFS.mkdirSync(target, { recursive: true, mode: 0o700 });
  for (const name of [
    "settings.json",
    "client-settings.json",
    "keybindings.json",
    "keybindings-migrations",
    "environment-id",
    "themes",
    "attachments",
    "providers",
  ]) {
    const file = NodePath.join(source, name);
    if (NodeFS.existsSync(file)) cloneInto(file, NodePath.join(target, name));
  }
  const secrets = NodePath.join(source, "secrets");
  if (NodeFS.existsSync(secrets)) {
    NodeFS.mkdirSync(NodePath.join(target, "secrets"), { recursive: true, mode: 0o700 });
    for (const name of NodeFS.readdirSync(secrets)) {
      if (NOT_COPIED_SECRETS.test(name)) continue;
      cloneInto(NodePath.join(secrets, name), NodePath.join(target, "secrets", name));
    }
  }
  // The window and network choices; not the frontend, because that one shows T3 Code.
  const { customFrontend: _frontend, ...desktop } = readJson(
    NodePath.join(source, "desktop-settings.json"),
    {},
  );
  if (!NodeFS.existsSync(NodePath.join(target, "desktop-settings.json"))) {
    writeWhole(NodePath.join(target, "desktop-settings.json"), JSON.stringify(desktop, null, 2));
  }

  const part = `${databaseOf(to)}.part`;
  NodeFS.rmSync(part, { force: true });
  const theirs = openReadOnly(databaseOf(from));
  try {
    if (migrationOf(theirs) > KNOWN_MIGRATION) {
      throw new Error("T3 Code is newer than this Freefall. Update Freefall first, then import.");
    }
    // SQLite's own copy: one moment in time, also while T3 Code is writing.
    await NodeSqlite.backup(theirs, part, { rate: 10_000 });
  } finally {
    theirs.close();
  }
  const db = new NodeSqlite.DatabaseSync(part);
  let chats;
  try {
    db.exec("PRAGMA journal_mode = DELETE; BEGIN IMMEDIATE");
    stopTheirWork(db);
    // New chats without a project get a folder of our own; the old ones know their own folder.
    db.prepare("UPDATE projection_projects SET workspace_root = ? WHERE workspace_root = ?").run(
      NodePath.join(to, "scratch"),
      NodePath.join(from, "scratch"),
    );
    db.exec("COMMIT");
    chats = chatsOf(db);
    remember(to, chats, chats);
  } finally {
    db.close();
  }
  writeWhole(NodePath.join(importFolder(to), MARKER), "");
  NodeFS.renameSync(part, databaseOf(to));
  return { chats: chats.length };
}

const tablesOf = (db, schema) =>
  db
    .prepare(
      `SELECT name FROM ${schema}.sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_search%'`,
    )
    .all()
    .map(({ name }) => name);
const columnsOf = (db, schema, table) =>
  db
    .prepare(`SELECT name FROM pragma_table_info(?, ?)`)
    .all(table, schema)
    .map(({ name }) => name);

const KEPT_BACKUPS = 3;
/** Our own chats as they were before this import. */
function backUp(to) {
  const db = new NodeSqlite.DatabaseSync(databaseOf(to));
  try {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    db.close();
  }
  const folder = NodePath.join(importFolder(to), "backups");
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  cloneInto(databaseOf(to), NodePath.join(folder, `${stamp}.sqlite`));
  const old = NodeFS.readdirSync(folder)
    .filter((name) => name.endsWith(".sqlite"))
    .sort()
    .slice(0, -KEPT_BACKUPS);
  for (const name of old) NodeFS.rmSync(NodePath.join(folder, name));
}

function someChats(from, to, roots) {
  if (!NodeFS.existsSync(databaseOf(from)))
    throw new Error("T3 Code has no chats on this computer");
  if (!NodeFS.existsSync(databaseOf(to))) throw new Error("Freefall has not been started yet");
  backUp(to);
  const db = new NodeSqlite.DatabaseSync(databaseOf(to));
  let ids;
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.prepare("ATTACH DATABASE ? AS theirs").run(
      `${NodeURL.pathToFileURL(databaseOf(from)).href}?mode=ro`,
    );
    db.exec("BEGIN IMMEDIATE");
    db.exec("CREATE TEMP TABLE coming (id TEXT PRIMARY KEY)");
    db.prepare(
      `INSERT OR IGNORE INTO coming
       SELECT thread_id FROM theirs.orchestration_v2_projection_threads
       WHERE deleted_at IS NULL
         AND COALESCE(json_extract(payload_json, '$.lineage.rootThreadId'), thread_id)
           IN (SELECT value FROM json_each(?))`,
    ).run(JSON.stringify(roots));
    ids = db
      .prepare("SELECT id FROM coming")
      .all()
      .map(({ id }) => id);
    if (ids.length === 0) throw new Error("T3 Code does not have these chats any more");

    // A project that both apps opened by themselves has two ids; the chats go to ours.
    const projects = db
      .prepare(
        `SELECT DISTINCT project_id AS id FROM theirs.orchestration_v2_projection_threads
         WHERE thread_id IN (SELECT id FROM coming)`,
      )
      .all();
    const moved = new Map();
    const shared = (table) => {
      const own = new Set(columnsOf(db, "main", table));
      return columnsOf(db, "theirs", table).filter((name) => own.has(name));
    };
    const projectColumns = shared("projection_projects").map(quote).join(", ");
    for (const { id } of projects) {
      if (db.prepare("SELECT 1 FROM main.projection_projects WHERE project_id = ?").get(id))
        continue;
      const root = db
        .prepare(
          "SELECT workspace_root AS path FROM theirs.projection_projects WHERE project_id = ?",
        )
        .get(id)?.path;
      const path = root === NodePath.join(from, "scratch") ? NodePath.join(to, "scratch") : root;
      const same = db
        .prepare(
          "SELECT project_id AS id FROM main.projection_projects WHERE workspace_root = ? AND deleted_at IS NULL",
        )
        .get(path ?? null);
      if (same) moved.set(id, same.id);
      else {
        db.prepare(
          `INSERT INTO main.projection_projects (${projectColumns})
           SELECT ${projectColumns} FROM theirs.projection_projects WHERE project_id = ?`,
        ).run(id);
        db.prepare(
          "UPDATE main.projection_projects SET workspace_root = ? WHERE project_id = ?",
        ).run(path ?? "", id);
      }
    }

    const own = new Set(tablesOf(db, "main"));
    const tables = tablesOf(db, "theirs").filter(
      (table) =>
        own.has(table) &&
        !SKIPPED_TABLES.has(table) &&
        columnsOf(db, "theirs", table).includes("thread_id"),
    );
    // Search looks at the chat while a message arrives, so the chats go in before their messages.
    const THREADS = "orchestration_v2_projection_threads";
    tables.sort((a, b) => Number(b === THREADS) - Number(a === THREADS));
    for (const table of tables.toReversed()) {
      db.exec(`DELETE FROM main.${quote(table)} WHERE thread_id IN (SELECT id FROM coming)`);
    }
    for (const table of tables) {
      const columns = shared(table).map(quote).join(", ");
      db.exec(`INSERT OR REPLACE INTO main.${quote(table)} (${columns})
        SELECT ${columns} FROM theirs.${quote(table)} WHERE thread_id IN (SELECT id FROM coming)`);
    }
    const transfers = "orchestration_v2_projection_context_transfers";
    const columns = shared(transfers).map(quote).join(", ");
    db.exec(`INSERT OR REPLACE INTO main.${transfers} (${columns})
      SELECT ${columns} FROM theirs.${transfers}
      WHERE target_thread_id IN (SELECT id FROM coming)`);
    for (const [theirsId, oursId] of moved) {
      db.prepare(
        `UPDATE main.${THREADS}
         SET project_id = ?, payload_json = json_set(payload_json, '$.projectId', ?)
         WHERE project_id = ? AND thread_id IN (SELECT id FROM coming)`,
      ).run(oursId, oursId, theirsId);
    }

    // Open pages continue from the last event they saw. Moving the newest event ahead, and calling
    // everything before it gone, makes them load the list again with the new chats in it.
    const head = db
      .prepare("SELECT MAX(sequence) AS head FROM main.orchestration_events")
      .get().head;
    if (head !== null) {
      const next = head + 1000;
      db.prepare("UPDATE main.orchestration_events SET sequence = ? WHERE sequence = ?").run(
        next,
        head,
      );
      db.prepare(
        `UPDATE main.orchestration_v2_projection_metadata SET last_sequence = ?
         WHERE projection_name = 'thread-projections'`,
      ).run(next);
      db.prepare(
        `INSERT INTO main.orchestration_v2_projection_metadata
           (projection_name, schema_version, last_sequence, updated_at)
         SELECT 'event-log-pruned-through', schema_version, ?, ? FROM main.orchestration_v2_projection_metadata
         WHERE projection_name = 'thread-projections'
         ON CONFLICT (projection_name) DO UPDATE SET last_sequence = excluded.last_sequence`,
      ).run(next - 1, new Date().toISOString());
    }
    writeWhole(NodePath.join(importFolder(to), MARKER), "");
    db.exec("COMMIT; DROP TABLE coming; DETACH DATABASE theirs");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  const theirs = openReadOnly(databaseOf(from));
  try {
    const wanted = new Set(roots);
    remember(
      to,
      chatsOf(theirs).filter((chat) => wanted.has(chat.id)),
      chatsOf(db),
    );
  } finally {
    theirs.close();
    db.close();
  }

  // Attachments are called after the chat they belong to.
  const pictures = NodePath.join(stateOf(from), "attachments");
  if (NodeFS.existsSync(pictures)) {
    for (const name of NodeFS.readdirSync(pictures)) {
      if (!ids.some((id) => name.startsWith(id))) continue;
      cloneInto(NodePath.join(pictures, name), NodePath.join(stateOf(to), "attachments", name));
    }
  }
  return { chats: roots.length };
}

if (process.argv[1] && NodeFS.realpathSync(process.argv[1]) === import.meta.filename) {
  const { values, positionals } = NodeUtil.parseArgs({
    allowPositionals: true,
    options: { from: { type: "string" }, to: { type: "string" }, request: { type: "string" } },
  });
  const from = NodePath.resolve(values.from ?? "");
  const to = NodePath.resolve(values.to ?? "");
  const result = NodePath.join(importFolder(to), "result.json");
  try {
    if (!values.from || !values.to || from === to) throw new Error("Give --from and --to");
    let done;
    if (positionals[0] === "everything") done = await everything(from, to);
    else {
      const { roots } = readJson(values.request, {});
      if (!Array.isArray(roots) || roots.length === 0) throw new Error("No chats were chosen");
      done = someChats(from, to, roots.map(String));
    }
    writeWhole(result, JSON.stringify({ ok: true, at: new Date().toISOString(), ...done }));
  } catch (error) {
    writeWhole(
      result,
      JSON.stringify({ ok: false, at: new Date().toISOString(), error: error.message }),
    );
    console.error(error);
    process.exitCode = 1;
  }
}
