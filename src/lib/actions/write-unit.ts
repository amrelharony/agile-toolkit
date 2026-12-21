/**
 * The write unit: one MCP `tools/call`'s entity writes, saved together when
 * its handler returns, each only if the row is still the one the handler
 * read (audit V3 FLOW-01).
 *
 * Why: an mcpHandler reads whole documents (an interview log, an
 * opportunity tree, a sprint), changes them and writes them back. Two calls
 * in flight at once (a JSON-RPC batch, or parallel `tools/call` requests)
 * read the same version, and the later write drops the earlier one's change:
 * two quotes sent to the Opportunity Tree at once left one node. Some 120
 * action files write this way, so the guard sits under all of them, in
 * server-store, rather than in each.
 *
 * How, inside a unit (see server-store.ts):
 * - every `user_entities` row a read returns has its `updated_at` noted, the
 *   first one seen per row ("absent" for no row): its token. A kind read in
 *   full (`serverListEntities`) also notes every other id of it as absent.
 *   A later read that sees a row at another version marks it, and a write
 *   to a marked row runs the handler again;
 * - upserts, deletes and bulk upserts are kept here instead of sent, and
 *   later reads in the same call see them (read-your-writes);
 * - when the handler returns, the rows about to be written are read again;
 *   a changed token means another write landed in between, so nothing is
 *   written and the handler runs again on the new rows (the MCP transport's
 *   runner, src/lib/mcp/write-unit-runner.ts). Otherwise each row is written
 *   as a compare-and-set on the token just read: an update only while
 *   `updated_at` is unchanged, an insert for a row that isn't there;
 * - a write after the handler has returned (one it started and didn't
 *   await) throws: it is neither saved unchecked nor kept and lost.
 *
 * This module is bundled for the browser with the actions (server-store
 * imports it), so it imports nothing from Node. The server-only runner puts
 * an AsyncLocalStorage on globalThis under WRITE_UNIT_SCOPE; without it
 * (the browser, a script, a test calling server-store directly) there is
 * never a unit and server-store writes at once, exactly as before.
 */

/** What a read saw of a row: absent, or there (live or a tombstone) at `updatedAt`. */
export type RowToken =
  | { readonly exists: false }
  | { readonly exists: true; readonly updatedAt: string; readonly deleted: boolean };

export const ABSENT: RowToken = Object.freeze({ exists: false as const });

/** Whether two tokens name the same version of a row (updated_at only rises). */
export const sameRowToken = (a: RowToken, b: RowToken): boolean =>
  a.exists ? b.exists && a.updatedAt === b.updatedAt : !b.exists;

/** A write waiting for the commit. */
export interface PendingWrite {
  readonly userId: string;
  readonly kind: string;
  readonly id: string;
  /** The entity as JSON (a copy, so a later change to the handler's object isn't written); `{}` for a tombstone. */
  readonly payload: unknown;
  readonly deleted: boolean;
}

/** How a row is named in an error: its kind and id. */
export const writeLabel = (w: { kind: string; id: string }): string => `${w.kind}/${w.id}`;

const rowKey = (userId: string, kind: string, id: string) => `${userId}\u0000${kind}\u0000${id}`;
const kindKey = (userId: string, kind: string) => `${userId}\u0000${kind}`;

/**
 * Another write changed a row this unit read (or was about to write) between
 * the read and the commit. The commit that met it wrote nothing it could not
 * undo; `unsaved` names the rows it was writing.
 */
export class WriteConflictError extends Error {
  unsaved: string[] = [];
  constructor(readonly entity: string) {
    super(`${entity} changed while this call was running`);
    this.name = "WriteConflictError";
  }
}

/**
 * The error for a write that came after its call's handler had returned (a
 * write the handler started and didn't wait for). Saving it then would skip
 * the unit's check, and keeping it would lose it, so it fails instead.
 */
export function lateWriteError(what: string): Error {
  return new Error(
    `A write to ${what} came after its MCP call's handler had returned, so it was not saved: an mcpHandler must await every write before it returns.`
  );
}

/** The error for a call that saved some of its writes and not the rest. */
export function partlySavedMessage(saved: string[], unsaved: string[], why: string): string {
  const were = (n: number) => (n === 1 ? "was" : "were");
  const rest = unsaved.length > 0 ? `; ${unsaved.join(", ")} ${were(unsaved.length)} not` : "";
  return `Only part of this call was saved: ${saved.join(", ")} ${were(saved.length)} saved${rest}, because ${why}. Read them before calling it again.`;
}

export class WriteUnit {
  private readonly tokens = new Map<string, RowToken>();
  private readonly listed = new Set<string>();
  private readonly pending = new Map<string, PendingWrite>();
  /** Rows two reads of this unit saw at different versions. */
  private readonly moved = new Set<string>();
  /**
   * What this unit has saved for good: rows written before a blob patch or
   * a versioned update (which write at once), and those writes themselves.
   * Once it holds anything the handler can't be run again (it would apply
   * them twice), so a later conflict ends the call with a clear error.
   */
  readonly saved: string[] = [];
  /** A commit inside the handler that failed: kept so a handler that catches it can't hide it. */
  failed: { error: unknown } | null = null;
  /**
   * Set once the handler has returned (or failed), before what it kept is
   * saved: from then on a write in this call's context throws (lateWriteError)
   * instead of reaching the database unchecked or being kept and lost.
   */
  closed = false;
  /** server-store's commit, attached by server-store itself (this module imports nothing). */
  committer: ((unit: WriteUnit) => Promise<void>) | null = null;

  /**
   * A read saw this row. The first sighting is the token. A later one at
   * another version marks the row moved: the handler may have used either
   * copy (two reads at once can answer in either order), so a write to the
   * row can't be checked against one version and runs the handler again.
   */
  noteRow(userId: string, kind: string, id: string, token: RowToken): void {
    const key = rowKey(userId, kind, id);
    const seen = this.tokens.get(key);
    if (seen) {
      if (!sameRowToken(seen, token)) this.moved.add(key);
      return;
    }
    // A kind read in full had no row for this id then.
    this.tokens.set(key, this.listed.has(kindKey(userId, kind)) ? ABSENT : token);
  }

  /** Every row of this kind was read: an id not among them was absent. */
  noteListed(userId: string, kind: string): void {
    this.listed.add(kindKey(userId, kind));
  }

  /** The token the commit must still find, or undefined for a row this unit never read. */
  expected(userId: string, kind: string, id: string): RowToken | undefined {
    return (
      this.tokens.get(rowKey(userId, kind, id)) ??
      (this.listed.has(kindKey(userId, kind)) ? ABSENT : undefined)
    );
  }

  /** Two reads of this unit saw the row at different versions (see noteRow). */
  hasMoved(userId: string, kind: string, id: string): boolean {
    return this.moved.has(rowKey(userId, kind, id));
  }

  /** This unit wrote the row: a later write in the same call compares against our own write. */
  wrote(userId: string, kind: string, id: string, token: RowToken): void {
    const key = rowKey(userId, kind, id);
    this.tokens.set(key, token);
    this.moved.delete(key);
  }

  /** Keep a write for the commit (a later write to the same row replaces it). */
  buffer(write: PendingWrite): void {
    if (this.closed) throw lateWriteError(writeLabel(write));
    this.pending.set(rowKey(write.userId, write.kind, write.id), write);
  }

  pendingWrite(userId: string, kind: string, id: string): PendingWrite | undefined {
    return this.pending.get(rowKey(userId, kind, id));
  }

  pendingOfKind(userId: string, kind: string): PendingWrite[] {
    return Array.from(this.pending.values()).filter((w) => w.userId === userId && w.kind === kind);
  }

  get hasPending(): boolean {
    return this.pending.size > 0;
  }

  /**
   * Hand the pending writes to a commit, in one fixed order (kind, then id).
   * server-store writes them one at a time in this order, so two units that
   * read the same rows and write them meet at the first: the one that loses
   * there has written nothing, and only it runs again. (A unit that read
   * after the other had saved some of the rows can lose further on; its
   * commit then puts back what it wrote.)
   */
  takePending(): PendingWrite[] {
    const out = Array.from(this.pending.values()).sort((a, b) =>
      a.kind === b.kind ? cmp(a.id, b.id) : cmp(a.kind, b.kind)
    );
    this.pending.clear();
    return out;
  }

  /** Write what is pending (server-store's commit). */
  async commit(): Promise<void> {
    if (!this.hasPending) return;
    if (!this.committer) {
      throw new Error("[write-unit] pending writes but no committer: server-store was not loaded");
    }
    await this.committer(this);
  }
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The globalThis key the server-only runner keeps its AsyncLocalStorage under. */
export const WRITE_UNIT_SCOPE = Symbol.for("agile-toolkit.write-unit-scope");

/** The slice of AsyncLocalStorage this module reads. */
export interface WriteUnitScope {
  getStore(): WriteUnit | undefined;
}

/**
 * The unit of the call this code runs in, closed once its handler has
 * returned; undefined outside one (the browser, a script, a test calling
 * server-store directly).
 */
export function activeWriteUnit(): WriteUnit | undefined {
  const scope = (globalThis as unknown as Record<symbol, WriteUnitScope | undefined>)[
    WRITE_UNIT_SCOPE
  ];
  return scope?.getStore();
}
