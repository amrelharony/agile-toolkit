/**
 * How the account takes a push of one `user_state` row (blob-adapter.ts
 * `write`), for the tests' stand-ins of it: a first row goes in only while
 * there is none, any other only over the row the page names by its
 * `updated_at`. Else nothing is written, as Postgres has it.
 */

type Sent = { store_key: string; payload: unknown; client_id: string };

interface StateTable {
  /** The row held under a key now. */
  read: (storeKey: string) => { updated_at: string } | null | undefined;
  /** Keep the row; its new timestamp. */
  save: (row: Sent & Record<string, unknown>) => string;
  /** Why this row isn't taken, if it isn't. */
  refuse?: (row: Sent) => { message: string; code?: string } | null | undefined;
  /** The request is on its way until this resolves. */
  arrives?: (row: Sent) => Promise<unknown> | undefined;
  /** The answer is on its way until this resolves. */
  answers?: (row: Sent) => Promise<unknown> | undefined;
}

type Answer = {
  data: { updated_at: string }[] | null;
  error: { message: string; code?: string } | null;
};

export function stateWrites({ read, save, refuse, arrives, answers }: StateTable) {
  const take = (row: Sent, over: string | null): Answer => {
    const error = refuse?.(row);
    if (error) return { data: null, error };
    const held = read(row.store_key)?.updated_at ?? null;
    if (over === null && held !== null) {
      return { data: null, error: { code: "23505", message: "duplicate key value" } };
    }
    return { data: held === over ? [{ updated_at: save(row) }] : [], error: null };
  };
  const send = async (row: Sent, over: string | null): Promise<Answer> => {
    const way = arrives?.(row);
    if (way) await way;
    const answer = take(row, over);
    const back = answers?.(row);
    if (back) await back;
    return answer;
  };
  return {
    insert: (row: Sent) => ({ select: () => send(row, null) }),
    update: (row: Omit<Sent, "store_key">) => {
      const where: Record<string, string> = {};
      const query = {
        eq: (column: string, value: string) => {
          where[column] = value;
          return query;
        },
        select: () => send({ ...row, store_key: where.store_key }, where.updated_at),
      };
      return query;
    },
  };
}
