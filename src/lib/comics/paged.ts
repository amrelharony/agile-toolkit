/**
 * Every row of a PostgREST read, a page at a time. PostgREST answers 1000 rows
 * at most, whatever the query asks for, so a read with no pages quietly stops
 * there once a table grows past it. Pure: the client and its filters come in
 * from the caller, so the public store and the owner routes share this.
 */

/** PostgREST answers 1000 rows at most, whatever the query asks for. */
export const PAGE_SIZE = 1000;
/** A runaway stop: far more rows than any of these reads will ever have. */
export const MAX_ROWS = 100_000;

export interface PageResult<T> {
  data: T[] | null;
  error: unknown;
}

/**
 * Every row of a query, a page at a time, once each. The pages are read while
 * scans keep arriving: a new row moves the rows after it down one, so a page
 * can repeat the last row of the one before. Keeping each row once by its key
 * means it's never counted twice. Null if any page fails.
 *
 * Each page must be the same order cut at `from`..`to`, and that order must be
 * total, or rows can fall between pages: allPages does that for you.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  keyOf: (row: T) => string,
  /** Told the error when a page fails, for callers that answer differently by its code. */
  onError?: (error: unknown) => void
): Promise<T[] | null> {
  const rows = new Map<string, T>();
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    const { data, error } = await page(offset, offset + PAGE_SIZE - 1);
    if (error || !data) {
      onError?.(error);
      return null;
    }
    for (const row of data) rows.set(keyOf(row), row);
    if (data.length < PAGE_SIZE) break;
  }
  return Array.from(rows.values());
}

/** A read that can be put in order and cut into pages: any supabase-js select or RPC. */
export interface PageableQuery<T> extends PromiseLike<PageResult<T>> {
  order(column: string, options: { ascending: boolean }): PageableQuery<T>;
  range(from: number, to: number): PageableQuery<T>;
}

/** A column and its direction. */
export type OrderBy = readonly [column: string, direction: "asc" | "desc"];

/**
 * allRows over a query, putting it in `order` before cutting each page. The
 * order is required: without one, PostgREST's pages can overlap or skip rows.
 * Its last column must make it total (a unique key, or the last of one).
 * `query` builds the read afresh for each page, filters and all.
 */
export function allPages<T>(
  query: () => PageableQuery<T>,
  order: readonly [OrderBy, ...OrderBy[]],
  keyOf: (row: T) => string,
  onError?: (error: unknown) => void
): Promise<T[] | null> {
  return allRows<T>(
    (from, to) => {
      let read = query();
      for (const [column, direction] of order) {
        read = read.order(column, { ascending: direction === "asc" });
      }
      return read.range(from, to);
    },
    keyOf,
    onError
  );
}
