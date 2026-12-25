import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

/**
 * Delete one of the owner's kudos from the `kudos` table: for the owner's
 * route (RLS client) and for MCP (service role, hence the explicit owner).
 * An id that isn't there is fine: it is gone either way.
 *
 * `reply_to` cascades on delete, but on the wall a reply outlives its parent
 * as a card of its own, so the replies are let go of first.
 */
export async function deleteKudosRow(
  supabase: SupabaseClient,
  ownerId: string,
  id: string
): Promise<PostgrestError | null> {
  const { error: replyError } = await supabase
    .from("kudos")
    .update({ reply_to: null })
    .eq("owner_id", ownerId)
    .eq("reply_to", id);
  if (replyError) return replyError;
  const { error } = await supabase.from("kudos").delete().eq("owner_id", ownerId).eq("id", id);
  return error;
}
