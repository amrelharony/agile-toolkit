import { create } from "zustand";

/**
 * What the owner's account refused: work this browser holds and has no more
 * tries for, because the database would refuse it again (too big, or a name
 * its rules don't take). The push only said so in the console, so the owner
 * found out on another device that it had never left this one.
 *
 * The engine reports here by adapter id and the shell's banner shows it
 * (components/data/storage-health-banner). Nothing is refused for a visitor.
 */
interface RefusedSync {
  /** Adapter ids (`entity:workspace:story`, `blob:agile-toolkit:picker`) and "history", oldest first. */
  ids: readonly string[];
  /** The owner closed the banner, until something else is refused. */
  dismissed: boolean;
  dismiss: () => void;
}

export const useRefusedSync = create<RefusedSync>((set) => ({
  ids: [],
  dismissed: false,
  dismiss: () => set({ dismissed: true }),
}));

export function reportRefused(id: string): void {
  if (useRefusedSync.getState().ids.includes(id)) return;
  useRefusedSync.setState((s) => ({ ids: [...s.ids, id], dismissed: false }));
}

/** The account took it, or it is gone from here. */
export function clearRefused(id: string): void {
  if (!useRefusedSync.getState().ids.includes(id)) return;
  useRefusedSync.setState((s) => ({ ids: s.ids.filter((x) => x !== id) }));
}

/** Signed out: what the account takes no longer matters here. */
export function clearAllRefused(): void {
  if (useRefusedSync.getState().ids.length > 0) useRefusedSync.setState({ ids: [] });
}

/** An id in words: "health check" for `entity:workspace:healthCheck`. */
function nameOf(id: string): string {
  return id
    .replace(/^(?:entity|blob):/, "")
    .replace(/^(?:workspace|agile-toolkit):/, "")
    .replace(/:v\d+$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[:_-]+/g, " ")
    .toLowerCase();
}

/** "story, risk, okr and 4 more". */
export function refusedNames(ids: readonly string[]): string {
  const names = Array.from(new Set(ids.map(nameOf)));
  const more = names.length - 3;
  return more > 0 ? `${names.slice(0, 3).join(", ")} and ${more} more` : names.join(", ");
}

/**
 * Whether the database refused what was sent, and would refuse it again: its
 * rules (PostgrestError codes), not the connection. Sending the same again
 * every few seconds never recovers; a changed one is sent as usual.
 */
export function isRefusal(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  if (!code) return false;
  return (
    code === "23514" || // check_violation (size cap, regex, etc.)
    code === "23502" || // not_null_violation
    code === "23505" || // unique_violation
    code === "23503" || // foreign_key_violation
    code === "22P02" || // invalid_text_representation
    code === "22P05" // untranslatable_character (a NUL in the text)
  );
}
