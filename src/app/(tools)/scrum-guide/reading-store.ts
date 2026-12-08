/**
 * Where the viewer is in the 2020 Scrum Guide: the top-level parts marked
 * read, the part to pick up at, and whether the toolkit's notes show. Kept
 * per viewer in this browser (`agile-toolkit:scrum-guide`), and synced to the
 * signed-in owner's account like every tool store (the saving line says so).
 * Amr has no verb that writes it.
 *
 * Read through `readReadingPlace`, because a synced or hand-edited value can
 * hold anything. The page rehydrates it on mount; the server always renders
 * the notes and no part read, so nothing differs at hydration.
 */

import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import { GUIDE_TOP_SECTIONS, isGuideSectionId, type GuideSectionId } from "@/lib/scrum-guide/ids";

export interface GuideReadingPlace {
  /** Top-level parts marked read, at most GUIDE_TOP_SECTIONS.length. */
  read: GuideSectionId[];
  /** The part to pick up at (null: none yet). */
  last: GuideSectionId | null;
  /** Whether the toolkit's notes show beside the Guide (default true). */
  showNotes: boolean;
}

/** Every key is in the first state, so a synced copy keeps all three. */
export const useGuideReading = createPersistedStore<GuideReadingPlace>("scrum-guide", {
  read: [],
  last: null,
  showNotes: true,
});

const TOP_IDS = new Set<string>(GUIDE_TOP_SECTIONS.map((s) => s.id));

/** The reading place as stored, with unknown parts dropped and the switch a boolean. */
export function readReadingPlace(raw: unknown): GuideReadingPlace {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const read = Array.isArray(v.read)
    ? Array.from(new Set(v.read.filter((id): id is GuideSectionId => TOP_IDS.has(String(id)))))
    : [];
  return {
    // In the Guide's order.
    read: GUIDE_TOP_SECTIONS.map((s) => s.id).filter((id) => read.includes(id)),
    last: isGuideSectionId(v.last) ? v.last : null,
    showNotes: typeof v.showNotes === "boolean" ? v.showNotes : true,
  };
}

/**
 * Mark a top-level part read (or, with `read` false, not read). Marking one
 * read moves "Pick up at" to the next part not yet read (none once every
 * part is read); marking one not read picks up there.
 */
export function setPartRead(id: GuideSectionId, read: boolean): void {
  if (!TOP_IDS.has(id)) return;
  useGuideReading.setState((s) => {
    const place = readReadingPlace(s);
    const marked = new Set(place.read);
    if (read) marked.add(id);
    else marked.delete(id);
    const order = GUIDE_TOP_SECTIONS.map((p) => p.id);
    const nextRead = order.filter((p) => marked.has(p));
    let last: GuideSectionId | null = id;
    if (read) {
      const at = order.indexOf(id);
      last = [...order.slice(at + 1), ...order.slice(0, at)].find((p) => !marked.has(p)) ?? null;
    }
    return { read: nextRead, last };
  });
}

/** Show or hide the toolkit's notes. */
export function setShowNotes(show: boolean): void {
  useGuideReading.setState({ showNotes: show });
}
