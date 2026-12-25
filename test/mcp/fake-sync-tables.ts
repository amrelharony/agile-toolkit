/**
 * A stateful, in-memory stand-in for the Supabase client over the two sync
 * tables server-store uses, `user_entities` and `user_state` (and `kudos`,
 * which it deletes from), for tests where writes must land and later reads
 * must see them (FLOW-01, the MCP write unit). Unlike the queue-driven chainable fakes
 * (user-state-blob-patch.test.ts), it answers from its own rows:
 *
 * - every insert, update and upsert stamps `updated_at` with a new, rising
 *   value, as the touch_sync_updated_at trigger does (migration 0005);
 * - an insert that meets an existing primary key answers code 23505 and
 *   inserts none of its rows, as one INSERT statement does;
 * - it supports what server-store sends: select (columns), eq (also of a
 *   text inside a JSON column, `payload->>boardId`), gt, in, not,
 *   order, limit, maybeSingle, insert, update, upsert and delete, each
 *   optionally followed by select. An `in` list matches what PostgREST would read from
 *   it as postgrest-js sends it (inListAsRead);
 * - each statement first waits a macrotask, so two calls in flight
 *   interleave, then runs `beforeStatement` (which may hold it, write
 *   something itself as another device would, or return `{ error }` to make
 *   it fail as the database would, writing nothing), then runs, then
 *   runs `afterStatement` (which may hold the answer, as a slow network
 *   would). `statements` records them all.
 *
 * Use it with
 *   vi.mock("@supabase/supabase-js", async () => {
 *     const { fakeDb } = await import("./fake-sync-tables");
 *     return { createClient: () => fakeDb.client() };
 *   });
 */

export type Row = Record<string, unknown>;

type Verb = "select" | "insert" | "update" | "upsert" | "delete";
type Filter = { op: "eq" | "gt" | "in" | "not"; col: string; value: unknown };

export interface Statement {
  table: string;
  verb: Verb;
  filters: Filter[];
  /** The rows an insert or upsert sends. */
  rows?: Row[];
  /** The values an update sets. */
  values?: Row;
  /** The columns asked back. */
  columns?: string;
  order?: string;
  limit?: number;
}

const PRIMARY_KEYS: Record<string, string[]> = {
  user_entities: ["user_id", "kind", "entity_id"],
  user_state: ["user_id", "store_key"],
  kudos: ["id"],
};

/** What `beforeStatement` returns to make a statement fail instead of running. */
export type Failure = { error: Record<string, unknown> };

/**
 * The values PostgREST reads from `.in(col, values)` as postgrest-js
 * (2.101) sends it: `in.(a,b)`, with a value quoted ("…") when it has a
 * comma or a parenthesis in it, and nothing escaped. PostgREST reads a
 * value that starts with a quote up to the next quote, a backslash taking
 * the character after it as it is; so a value with a quote or a backslash
 * in it can come out as something else, and match nothing.
 */
export function inListAsRead(values: readonly unknown[]): string[] {
  const sent = Array.from(new Set(values))
    .map((v) => (typeof v === "string" && /[,()]/.test(v) ? `"${v}"` : `${v}`))
    .join(",");
  const out: string[] = [];
  let i = 0;
  while (i <= sent.length) {
    let end: number;
    if (sent[i] === '"') {
      let value = "";
      let j = i + 1;
      for (; j < sent.length && sent[j] !== '"'; j++) {
        if (sent[j] === "\\") j++;
        value += sent[j] ?? "";
      }
      out.push(value);
      end = sent.indexOf(",", j);
    } else {
      end = sent.indexOf(",", i);
      out.push(sent.slice(i, end === -1 ? undefined : end));
    }
    if (end === -1) break;
    i = end + 1;
  }
  return out;
}

/** A column's value, or a text inside a JSON column (`payload->>boardId`), null when it isn't there. */
function valueOf(row: Row, col: string): unknown {
  const [column, key] = col.split("->>");
  if (key === undefined) return row[col];
  const inside = (row[column] as Row | null | undefined)?.[key];
  return inside === undefined || inside === null ? null : String(inside);
}

const copy = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

export class FakeSyncTables {
  private readonly tables = new Map<string, Map<string, Row>>();
  private stamp = 0;
  readonly statements: Statement[] = [];
  beforeStatement: ((s: Statement) => void | Failure | Promise<void | Failure>) | null = null;
  afterStatement: ((s: Statement) => void | Promise<void>) | null = null;

  reset(): void {
    this.tables.clear();
    this.statements.length = 0;
    this.beforeStatement = null;
    this.afterStatement = null;
  }

  /** A new updated_at, later than every one before (the trigger's now()). */
  nextStamp(): string {
    this.stamp += 1;
    return new Date(Date.UTC(2026, 11, 21, 9, 0, 0) + this.stamp).toISOString();
  }

  private table(name: string): Map<string, Row> {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }

  private keyOf(table: string, row: Row): string {
    const cols = PRIMARY_KEYS[table];
    if (!cols) throw new Error(`fake: unknown table ${table}`);
    return cols.map((c) => String(row[c])).join("\u0000");
  }

  /**
   * Write a row directly, as another device or call would (no latency, no
   * statement recorded): merged over the row there, stamped anew.
   */
  write(table: string, row: Row): Row {
    const t = this.table(table);
    const key = this.keyOf(table, row);
    const next: Row = {
      ...(table === "user_entities" ? { deleted: false, client_id: "other-device" } : {}),
      ...(t.get(key) ?? {}),
      ...copy(row),
      updated_at: this.nextStamp(),
    };
    t.set(key, next);
    return copy(next);
  }

  /** An entity row as stored (a copy), or undefined. */
  entity(userId: string, kind: string, id: string): Row | undefined {
    return copy(this.table("user_entities").get([userId, kind, id].join("\u0000")));
  }

  /** A user_state row as stored (a copy), or undefined. */
  blob(userId: string, storeKey: string): Row | undefined {
    return copy(this.table("user_state").get([userId, storeKey].join("\u0000")));
  }

  /** A kudos row as stored (a copy), or undefined. */
  kudos(id: string): Row | undefined {
    return copy(this.table("kudos").get(id));
  }

  /** Hold the first `n` writes to `table` until all `n` are waiting, then let every write through. */
  holdFirstWrites(n: number, table = "user_entities"): void {
    const waiting: Array<() => void> = [];
    let open = false;
    this.beforeStatement = (s) => {
      if (open || s.verb === "select" || s.table !== table) return;
      return new Promise<void>((resolve) => {
        waiting.push(resolve);
        if (waiting.length >= n) {
          open = true;
          for (const r of waiting) r();
        }
      });
    };
  }

  client(): { from: (table: string) => Query } {
    return { from: (table: string) => new Query(this, table) };
  }

  /** Run one statement against the rows. */
  execute(s: Statement, single: boolean): { data: unknown; error: unknown } {
    const t = this.table(s.table);
    const matches = (row: Row) =>
      s.filters.every((f) =>
        f.op === "eq"
          ? valueOf(row, f.col) === f.value
          : f.op === "gt"
            ? String(row[f.col]) > String(f.value)
            : f.op === "not"
              ? (row[f.col] ?? null) !== null
              : (f.value as unknown[]).includes(row[f.col])
      );
    const project = (rows: Row[]) =>
      s.columns && s.columns !== "*"
        ? rows.map((r) =>
            Object.fromEntries(
              s.columns!.split(",").map((c) => [c.trim(), copy(r[c.trim()])] as const)
            )
          )
        : rows.map((r) => copy(r));

    if (s.verb === "select") {
      let rows = Array.from(t.values()).filter(matches);
      if (s.order) {
        const col = s.order;
        rows.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1));
      }
      if (s.limit !== undefined) rows = rows.slice(0, s.limit);
      const found = project(rows);
      if (single) {
        if (found.length > 1) return { data: null, error: { message: "fake: more than one row" } };
        return { data: found[0] ?? null, error: null };
      }
      return { data: found, error: null };
    }

    if (s.verb === "insert") {
      const rows = s.rows ?? [];
      const keys = rows.map((r) => this.keyOf(s.table, r));
      if (keys.some((k, i) => t.has(k) || keys.indexOf(k) !== i)) {
        return {
          data: null,
          error: { code: "23505", message: "duplicate key value violates unique constraint" },
        };
      }
      const written = rows.map((r, i) => {
        const row: Row = {
          ...(s.table === "user_entities" ? { deleted: false } : {}),
          ...copy(r),
          updated_at: this.nextStamp(),
        };
        t.set(keys[i], row);
        return row;
      });
      return { data: s.columns ? project(written) : null, error: null };
    }

    if (s.verb === "update") {
      const written: Row[] = [];
      for (const [key, row] of Array.from(t.entries())) {
        if (!matches(row)) continue;
        const next = { ...row, ...copy(s.values ?? {}), updated_at: this.nextStamp() };
        t.set(key, next);
        written.push(next);
      }
      return { data: s.columns ? project(written) : null, error: null };
    }

    if (s.verb === "delete") {
      for (const [key, row] of Array.from(t.entries())) if (matches(row)) t.delete(key);
      return { data: null, error: null };
    }

    // upsert
    const written = (s.rows ?? []).map((r) => {
      const key = this.keyOf(s.table, r);
      const row: Row = {
        ...(s.table === "user_entities" ? { deleted: false } : {}),
        ...(t.get(key) ?? {}),
        ...copy(r),
        updated_at: this.nextStamp(),
      };
      t.set(key, row);
      return row;
    });
    return { data: s.columns ? project(written) : null, error: null };
  }
}

/** One chained statement; awaiting it (or maybeSingle) runs it once. */
class Query implements PromiseLike<{ data: unknown; error: unknown }> {
  private verb: Verb | null = null;
  private readonly filters: Filter[] = [];
  private columns: string | undefined;
  private rows: Row[] | undefined;
  private values: Row | undefined;
  private orderBy: string | null = null;
  private limitTo: number | null = null;
  private single = false;

  constructor(
    private readonly db: FakeSyncTables,
    private readonly tableName: string
  ) {}

  select(columns = "*") {
    if (this.verb === null) this.verb = "select";
    this.columns = columns;
    return this;
  }
  eq(col: string, value: unknown) {
    this.filters.push({ op: "eq", col, value });
    return this;
  }
  gt(col: string, value: unknown) {
    this.filters.push({ op: "gt", col, value });
    return this;
  }
  /** Only `not(col, "is", null)`. */
  not(col: string, op: "is", value: null) {
    this.filters.push({ op: "not", col, value });
    return this;
  }
  in(col: string, values: unknown[]) {
    this.filters.push({ op: "in", col, value: inListAsRead(values) });
    return this;
  }
  order(col: string) {
    this.orderBy = col;
    return this;
  }
  limit(n: number) {
    this.limitTo = n;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.verb = "insert";
    this.rows = copy(Array.isArray(rows) ? rows : [rows]);
    return this;
  }
  upsert(rows: Row | Row[]) {
    this.verb = "upsert";
    this.rows = copy(Array.isArray(rows) ? rows : [rows]);
    return this;
  }
  update(values: Row) {
    this.verb = "update";
    this.values = copy(values);
    return this;
  }
  delete() {
    this.verb = "delete";
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this.run();
  }
  then<A = { data: unknown; error: unknown }, B = never>(
    onFulfilled?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    return this.run().then(onFulfilled, onRejected);
  }

  private async run(): Promise<{ data: unknown; error: unknown }> {
    await new Promise((r) => setTimeout(r, 0));
    const s: Statement = {
      table: this.tableName,
      verb: this.verb ?? "select",
      filters: this.filters,
      ...(this.rows ? { rows: this.rows } : {}),
      ...(this.values ? { values: this.values } : {}),
      ...(this.columns ? { columns: this.columns } : {}),
      ...(this.orderBy ? { order: this.orderBy } : {}),
      ...(this.limitTo !== null ? { limit: this.limitTo } : {}),
    };
    this.db.statements.push(s);
    const failure = this.db.beforeStatement ? await this.db.beforeStatement(s) : undefined;
    if (failure) return { data: null, error: failure.error };
    const result = this.db.execute(s, this.single);
    if (this.db.afterStatement) await this.db.afterStatement(s);
    return result;
  }
}

/** The one instance a test file's vi.mock hands server-store. */
export const fakeDb = new FakeSyncTables();
