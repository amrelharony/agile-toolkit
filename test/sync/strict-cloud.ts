import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonbBytes } from "@/lib/utils/json-bytes";

/**
 * A stand-in for the owner's account that refuses what Postgres refuses, and
 * as it does: a request is one statement, so one bad row refuses them all.
 * The limits are the migrations' (database-contract.test.ts holds the code's
 * copy of them to the files).
 */

interface SentRow {
  entity_id?: string;
  store_key?: string;
  client_event_id?: string;
  kind?: string;
  payload: unknown;
  occurred_at?: string;
}

const refusal = (code: string, message: string) => ({ code, message, details: null, hint: null });

/** Why the database wouldn't store `row`, or null. */
function refusalOf(table: string, row: SentRow, takesColons: boolean) {
  const json = JSON.stringify(row);
  // Escapes one at a time, so a typed "\\u0000" isn't one.
  const escapes = Array.from(json.matchAll(/\\(u[0-9a-f]{4}|[\s\S])/gi), (m) => m[1].toLowerCase());
  if (escapes.includes("u0000")) return refusal("22P05", "unsupported Unicode escape sequence");
  if (escapes.some((e) => /^ud[89a-f]/.test(e))) {
    return refusal("22P02", "invalid input syntax for type json");
  }
  const check = (name: string) =>
    refusal("23514", `new row for relation "${table}" violates check constraint "${name}"`);
  const size = jsonbBytes(JSON.stringify(row.payload));
  if (table === "user_entities") {
    if (!takesColons && row.kind?.includes(":")) return check("user_entities_kind_check");
    if ((row.entity_id ?? "").length > 64) return check("user_entities_entity_id_check");
    if (size > 524_288) return check("user_entities_payload_check");
  }
  if (table === "user_state" && size > 1_048_576) return check("user_state_payload_check");
  if (table === "history_events") {
    if (size > 32_768) return check("history_events_payload_check");
    if (Date.parse(row.occurred_at ?? "") > Date.now() + 300_000) {
      return check("history_events_occurred_at_check");
    }
  }
  return null;
}

export interface StrictCloud {
  client: SupabaseClient;
  /** What the account holds, by entity id, store key or event id. */
  held: Map<string, unknown>;
  /** How many rows each write carried, refused ones included. */
  writes: number[];
  /** False: the database as migration 0005 left it. */
  takesColons: boolean;
}

export function strictCloud(): StrictCloud {
  const cloud: StrictCloud = {
    held: new Map(),
    writes: [],
    takesColons: true,
    client: undefined as never,
  };
  let clock = 0;
  const from = (table: string) => {
    let answer: { data: unknown; error: unknown } = { data: [], error: null };
    const query: Record<string, unknown> = {
      upsert: (given: SentRow | SentRow[]) => {
        const rows = [given].flat();
        cloud.writes.push(rows.length);
        const error = rows
          .map((r) => refusalOf(table, r, cloud.takesColons))
          .find((e) => e !== null);
        if (error) {
          answer = { data: null, error };
          return query;
        }
        const updated_at = new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString();
        for (const r of rows) {
          cloud.held.set(r.entity_id ?? r.store_key ?? r.client_event_id ?? "", r.payload);
        }
        answer = { data: rows.map((r) => ({ ...r, updated_at })), error: null };
        return query;
      },
      single: async () => ({
        data: Array.isArray(answer.data) ? answer.data[0] : null,
        error: answer.error,
      }),
      // The account has no row yet.
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (r: typeof answer) => unknown) => Promise.resolve(answer).then(resolve),
    };
    for (const step of ["select", "eq", "is", "in", "gt", "order", "limit"]) {
      query[step] = () => query;
    }
    return query;
  };
  cloud.client = { from } as unknown as SupabaseClient;
  return cloud;
}
