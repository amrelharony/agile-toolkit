/**
 * Owner-side kudos removal.
 *
 *   DELETE /api/kudos/[id] — delete the kudos from the kudos table.
 *
 * The wall removes the card from the workspace store at once; this keeps
 * the header's Recent kudos, which reads the table, in step. Idempotent: an
 * id that isn't there answers ok.
 */

import type { NextRequest } from "next/server";
import { requireAuthorizedUser } from "@/lib/auth/require-user";
import { deleteKudosRow } from "@/lib/kudos/delete-row";

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  let user, supabase;
  try {
    ({ user, supabase } = await requireAuthorizedUser());
  } catch (resp) {
    if (resp instanceof Response) return resp;
    throw resp;
  }

  const id = params.id;
  if (typeof id !== "string" || id.length === 0 || id.length > 64) {
    return Response.json({ error: "invalid_kudos_id" }, { status: 400 });
  }

  const error = await deleteKudosRow(supabase, user.id, id);
  if (error) {
    // eslint-disable-next-line no-console
    console.error("[kudos DELETE] supabase error", error.code, error.message);
    return Response.json({ error: "server_error" }, { status: 500 });
  }
  return Response.json({ ok: true });
}
