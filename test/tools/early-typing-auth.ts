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
