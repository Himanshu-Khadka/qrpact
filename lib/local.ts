import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync, readdirSync } from "node:fs";
import type { D1Database } from "@cloudflare/workers-types";

export function sqlite(file = ":memory:"): D1Database {
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=3000");
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec("CREATE TABLE IF NOT EXISTS applied(name TEXT PRIMARY KEY)");
    for (const name of readdirSync("migrations")
      .filter((s) => s.endsWith(".sql"))
      .sort()) {
      if (db.prepare("SELECT 1 FROM applied WHERE name=?").get(name)) continue;
      db.exec(readFileSync("migrations/" + name, "utf8"));
      db.prepare("INSERT INTO applied VALUES(?)").run(name);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  function prepare(sql: string) {
    const statement = db.prepare(sql);
    let args: (number | string)[] = [];
    return {
      bind(...values: typeof args) {
        args = values;
        return this;
      },
      batchResult() {
        return statement.columns().length ? this.all() : this.run();
      },
      first() {
        return statement.get(...args) || null;
      },
      all() {
        return { results: statement.all(...args) };
      },
      run() {
        return { meta: statement.run(...args) };
      },
    };
  }
  return {
    prepare,
    batch(list: ReturnType<typeof prepare>[]) {
      db.exec("BEGIN");
      try {
        const result = list.map((x) => x.batchResult());
        db.exec("COMMIT");
        return result;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  } as unknown as D1Database;
}
let db: D1Database;
export function localDB() {
  mkdirSync(".local", { recursive: true });
  return (db ??= sqlite(".local/qrpact.sqlite"));
}
