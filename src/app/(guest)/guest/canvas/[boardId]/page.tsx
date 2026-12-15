import { redirect, notFound } from "next/navigation";
import { getGuestSession } from "@/lib/auth/guest-session";
import { resolveGuestInvite } from "@/lib/squads/invites";
import { isValidGuestPathSegment } from "@/lib/squads/validate";
import { GuestCanvasClient } from "./guest-canvas-client";

export const metadata = {
  title: "Canvas",
};

interface Params {
  boardId: string;
}

export default async function GuestCanvasPage({ params }: { params: Params }) {
  if (!isValidGuestPathSegment(params.boardId)) {
    notFound();
  }
  const session = await getGuestSession();
  if (!session) {
    // Preserve the originally-requested URL so the join flow can
    // return the guest to the board the owner actually shared with
    // them, not the generic /guest home.
    redirect(`/guest/join?next=${encodeURIComponent(`/guest/canvas/${params.boardId}`)}`);
  }
  const invite = await resolveGuestInvite({
    squadId: session.squadId,
    profileId: session.profileId,
    toolId: "canvas",
    entityId: params.boardId,
  });
  if (!invite) {
    notFound();
  }
  return (
    <GuestCanvasClient
      boardId={params.boardId}
      role={invite.role}
      // The board's owner, from the invite: the board session's anchor,
      // so only the owner's record (and its co-facilitators') is taken.
      ownerId={invite.ownerId}
      profile={{
        id: session.profileId,
        displayName: session.displayName,
        color: session.color,
      }}
    />
  );
}
