import { AsyncLocalStorage } from "node:async_hooks";
import {
  WRITE_UNIT_SCOPE,
  WriteConflictError,
  WriteUnit,
  partlySavedMessage,
} from "@/lib/actions/write-unit";

/**
 * Runs one MCP `tools/call` handler as a write unit (audit V3 FLOW-01; the
 * unit itself is described in src/lib/actions/write-unit.ts).
 *
 * Server-only: this is the one place that imports node:async_hooks. The
 * AsyncLocalStorage lives on globalThis under WRITE_UNIT_SCOPE, which is how
 * server-store (bundled for the browser too, so it imports nothing from
 * Node) finds the unit of the call it runs in.
 */

type ScopeHolder = Record<symbol, AsyncLocalStorage<WriteUnit> | undefined>;

function scope(): AsyncLocalStorage<WriteUnit> {
  const holder = globalThis as unknown as ScopeHolder;
  return (holder[WRITE_UNIT_SCOPE] ??= new AsyncLocalStorage<WriteUnit>());
}

/** How many times a call runs before it gives up on rows that keep changing under it. */
export const WRITE_UNIT_ATTEMPTS = 4;

/** The longest pause before a call's second run, in ms; it doubles before each run after. */
export const WRITE_UNIT_BACKOFF_MS = 10;

/**
 * A random pause before run `attempt`, so two calls that met don't run again
 * in step and meet again the same way.
 */
function pauseBefore(attempt: number): Promise<void> {
  const most = WRITE_UNIT_BACKOFF_MS * Math.pow(2, attempt - 2);
  return new Promise((resolve) => setTimeout(resolve, Math.random() * most));
}

/**
 * Run `run` in a fresh unit and save its writes when it returns. When
 * another write changed a row it read before the save, nothing of it is
 * saved and, after a short random pause, it runs again on the new rows, up
 * to `attempts` times in all; then it fails with an error that says nothing
 * was saved.
 *
 * `run` gets the attempt number (1 first). It must be safe to run again:
 * its writes go through server-store, which keeps them in the unit until
 * the end. A blob patch or a versioned update saves at once; after one of
 * those (or the rows saved just before it) a conflict can't be retried, so
 * the call ends with an error naming what was and wasn't saved.
 *
 * Any other error (the handler's own, or the database's) ends the call as
 * before; what the handler had not saved yet is dropped.
 *
 * `run` must await its writes: one that comes after it has returned throws
 * (see WriteUnit.closed).
 */
export async function runInWriteUnit<T>(
  run: (attempt: number) => Promise<T>,
  attempts: number = WRITE_UNIT_ATTEMPTS
): Promise<T> {
  let conflict: WriteConflictError | null = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) await pauseBefore(attempt);
    const unit = new WriteUnit();
    try {
      const result = await scope().run(unit, () => run(attempt));
      if (unit.failed) throw unit.failed.error;
      // Closed before the save: a write the handler started and didn't wait
      // for now throws, rather than being kept after the save took the rest
      // (and lost) or sent unchecked after it.
      unit.closed = true;
      await unit.commit();
      return result;
    } catch (err) {
      // A commit inside the handler that failed is the cause, even when the
      // handler caught it and then failed (or returned) some other way.
      const cause = unit.failed ? unit.failed.error : err;
      if (!(cause instanceof WriteConflictError)) throw cause;
      if (unit.saved.length > 0) {
        throw new Error(
          partlySavedMessage(
            unit.saved,
            cause.unsaved,
            `${cause.entity} changed while this call was running`
          )
        );
      }
      conflict = cause;
    } finally {
      unit.closed = true;
    }
  }
  throw new Error(
    `Nothing was saved: ${conflict?.entity ?? "a row it read"} changed while this call was running, ${attempts} times. Call it again.`
  );
}
