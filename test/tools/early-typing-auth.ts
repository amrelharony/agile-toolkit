/**
 * The sign-in context as the early-typing tests need it. The app shell's
 * AuthProvider starts at "loading" on the server and in the first client
 * render, then settles in a mount effect; every useAuthOptional() consumer
 * (useHistoryLogger, in nearly every tool) re-renders then. This double keeps
 * that contract.
 *
 * Its own module, importing only React, so a vi.mock factory can load it:
 *
 *   vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
 *     ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
 *     useAuthOptional: (await import("./early-typing-auth")).useAuthDouble,
 *   }));
 */
import { useSyncExternalStore } from "react";

const LOADING = { status: "loading", user: null, profile: null, error: null };
let value: Record<string, unknown> = LOADING;
const subs = new Set<() => void>();

export const authDouble = {
  /** Signed-out, as an anonymous visitor's check settles. */
  settle() {
    value = { status: "anonymous", user: null, profile: null, error: null };
    subs.forEach((f) => f());
  },
  /** Back to "loading", for the next test. */
  reset() {
    value = LOADING;
  },
};

const GUEST = {
  profileId: "guest-1",
  squadId: "squad-1",
  displayName: "Guest",
  color: "#22c55e",
  squadOwnerId: "owner-1",
};

/**
 * A squad guest's sign-in, read on the server from their cookie
 * (getGuestSession), with an editor's invite to whatever they open
 * (resolveGuestInvite). For the whole-app census's guest pages:
 *
 *   vi.mock("@/lib/auth/guest-session", async (importOriginal) => {
 *     const { guestDouble } = await import("./early-typing-auth");
 *     return { ...(await importOriginal()), getGuestSession: async () => guestDouble.session };
 *   });
 */
export const guestDouble = {
  session: null as typeof GUEST | null,
  invite: {
    id: "invite-1",
    toolId: "planning-poker",
    entityId: "entity-1",
    role: "editor" as const,
    ownerId: GUEST.squadOwnerId,
    squadId: GUEST.squadId,
    pinnedToProfileId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: null,
  },
  /** A guest with a session, or someone without one yet. */
  signIn(yes: boolean) {
    guestDouble.session = yes ? GUEST : null;
  },
};

/** Stands in for useAuthOptional. */
export function useAuthDouble() {
  return useSyncExternalStore(
    (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => value,
    () => LOADING
  ) as never;
}
