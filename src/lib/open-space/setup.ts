/**
 * Open Space's set up, checked before it is saved (`validateOpenSpace`):
 * the title and the theme as a question, an optional date, the spaces
 * (a name, optional seats) and the time slots (a label, an optional start
 * and length). It enforces the CRUD's caps, so a page's save is never one
 * Amr's update of the same event would be refused.
 *
 * Pure: no store, no React.
 */

import { editedOver } from "@/lib/utils/edited-over";
import type { FormErrors, Validation } from "@/lib/utils/form";
import {
  BOARD_LANE_ID_RE,
  type OpenSpaceEvent,
  type OpenSpaceSlot,
  type OpenSpaceSpace,
} from "@/lib/stores/workspace-types";
import { numberText } from "@/lib/utils/typed-number";
import {
  DEFAULT_SLOTS,
  DEFAULT_SPACE_NAMES,
  OPEN_SPACE_MAX,
  TIME_RE,
  isDay,
  lineKey,
  nextLaneId,
  oneLine,
  readSessions,
} from "./model";

/** A space as the form holds it: `id` for one the event already has. */
export interface SpaceDraft {
  id?: string;
  name: string;
  /** As typed: "" for none. */
  seats: string;
}

/** A slot as the form holds it: `id` for one the event already has. */
export interface SlotDraft {
  id?: string;
  label: string;
  /** "HH:MM", or "" for none. */
  start: string;
  /** As typed: "" for none. */
  minutes: string;
}

export interface SetupDraft {
  title: string;
  theme: string;
  /** YYYY-MM-DD, or "". */
  date: string;
  spaces: SpaceDraft[];
  slots: SlotDraft[];
  /**
   * The lane ids the event had when the form opened (`setupOf`). A new
   * space or slot never takes one, so the sessions of a lane removed in the
   * same save go back to Not placed yet rather than into the new lane.
   */
  takenIds?: { spaces: readonly string[]; slots: readonly string[] };
}

export interface SetupValues {
  title: string;
  theme: string;
  date?: string;
  spaces: OpenSpaceSpace[];
  slots: OpenSpaceSlot[];
}

/** A new event's draft: four spaces and three slots to start from. */
export function blankSetup(): SetupDraft {
  return {
    title: "",
    theme: "",
    date: "",
    spaces: DEFAULT_SPACE_NAMES.map((name) => ({ name, seats: "" })),
    slots: DEFAULT_SLOTS.map((s) => ({
      label: s.label,
      start: s.start,
      minutes: String(s.minutes),
    })),
  };
}

/** An event's set up as the form edits it. */
export function setupOf(e: OpenSpaceEvent): SetupDraft {
  return {
    title: e.title,
    theme: e.theme,
    date: e.date ?? "",
    spaces: e.spaces.map((s) => ({
      id: s.id,
      name: s.name,
      seats: s.seats ? String(s.seats) : "",
    })),
    slots: e.slots.map((s) => ({
      id: s.id,
      label: s.label,
      start: s.start ?? "",
      minutes: s.minutes ? String(s.minutes) : "",
    })),
    takenIds: { spaces: e.spaces.map((s) => s.id), slots: e.slots.map((s) => s.id) },
  };
}

/**
 * The draft with the lane ids the stored event has now added to its
 * `takenIds`: a space or slot added elsewhere while the form was open (Amr's
 * update of the event) is never handed to a new row, so the sessions placed
 * on it stay there (`withSetup`) rather than under a differently named lane.
 */
export function withStoredLanes(
  d: SetupDraft,
  stored: Pick<OpenSpaceEvent, "spaces" | "slots"> | null | undefined
): SetupDraft {
  if (!stored) return d;
  return {
    ...d,
    takenIds: {
      spaces: [...(d.takenIds?.spaces ?? []), ...stored.spaces.map((s) => s.id)],
      slots: [...(d.takenIds?.slots ?? []), ...stored.slots.map((s) => s.id)],
    },
  };
}

/**
 * The spaces (or slots) stored `now` with what the form did to its rows since
 * it opened on `opened`: one added, changed or removed elsewhere meanwhile
 * stays that way, after the form's own rows when it is new.
 */
function lanesOver<T extends { id: string }>(
  now: readonly T[],
  opened: readonly T[],
  edited: readonly T[],
  max: number,
  nameOf: (lane: T) => string
): T[] {
  const byId = (lanes: readonly T[]) => new Map(lanes.map((x) => [x.id, x]));
  const [stored, was] = [byId(now), byId(opened)];
  const kept = edited.flatMap((x) => {
    const before = was.get(x.id);
    const lane = stored.get(x.id);
    if (!before) return [x];
    return lane ? [editedOver(lane, before, x)] : [];
  });
  const names = new Set(kept.map((x) => lineKey(nameOf(x))));
  const since = now.filter((x) => !was.has(x.id) && !names.has(lineKey(nameOf(x))));
  const lanes = [...kept, ...since].slice(0, max);
  // Each tab took out the other's last one: an event always has a lane.
  return lanes.length > 0 ? lanes : [...edited];
}

/**
 * `now`, the event as stored, with what the set up form changed since it
 * opened on `opened`: a field nobody touched in the form keeps what another
 * tab, or Amr, has saved in it meanwhile. Sessions in a space or a time slot
 * that went go back to Not placed yet.
 */
export function withSetup(
  now: OpenSpaceEvent,
  opened: OpenSpaceEvent,
  v: SetupValues
): OpenSpaceEvent {
  const { title, theme, date } = v;
  const next = {
    ...editedOver(now, opened, { ...opened, title, theme, date }),
    spaces: lanesOver(now.spaces, opened.spaces, v.spaces, OPEN_SPACE_MAX.spaces, (x) => x.name),
    slots: lanesOver(now.slots, opened.slots, v.slots, OPEN_SPACE_MAX.slots, (x) => x.label),
  };
  return { ...next, sessions: readSessions(now.sessions, next) };
}

/** A whole number typed in a field: undefined for blank, NaN for anything else. */
function wholeOf(raw: string): number | undefined {
  const t = numberText(raw);
  if (!t) return undefined;
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

/**
 * The set up checked: a blank title or theme, a bad date, no space or no
 * slot, a nameless or repeated space or slot, seats outside 1–999, a start
 * that isn't a time and a length outside 15–240 minutes are each named on
 * their own field (`space-2-name`, `slot-1-start`…). Kept ids stay; new
 * rows get the next lane id that is neither in the draft nor in its
 * `takenIds`, so a removed lane's id is never handed to a new one.
 */
export function validateOpenSpace(d: SetupDraft): Validation<SetupValues, string> {
  const errors: FormErrors<string> = {};
  const title = oneLine(d.title);
  const theme = oneLine(d.theme);
  if (!title) errors.title = "Give the event a title.";
  else if (title.length > OPEN_SPACE_MAX.title) {
    errors.title = `Keep the title to ${OPEN_SPACE_MAX.title} characters.`;
  }
  if (!theme) errors.theme = "Write the theme as a question.";
  else if (theme.length > OPEN_SPACE_MAX.theme) {
    errors.theme = `Keep the theme to ${OPEN_SPACE_MAX.theme} characters.`;
  }
  const date = d.date.trim();
  if (date && !isDay(date)) errors.date = "Pick a date, or leave it empty.";
  // A year left half typed ("0202") is a real day too.
  else if (date && date < "2000-01-01") errors.date = "Check the year.";

  if (d.spaces.length === 0) errors.spaces = "Add at least one space.";
  else if (d.spaces.length > OPEN_SPACE_MAX.spaces) {
    errors.spaces = `An open space holds ${OPEN_SPACE_MAX.spaces} spaces at most.`;
  }
  const spaceNames = new Set<string>();
  d.spaces.forEach((s, i) => {
    const name = oneLine(s.name);
    if (!name) errors[`space-${i}-name`] = "Name this space.";
    else if (name.length > OPEN_SPACE_MAX.spaceName) {
      errors[`space-${i}-name`] = `Keep a space's name to ${OPEN_SPACE_MAX.spaceName} characters.`;
    } else if (spaceNames.has(lineKey(name))) {
      errors[`space-${i}-name`] = "Another space has this name.";
    }
    spaceNames.add(lineKey(name));
    const seats = wholeOf(s.seats);
    if (seats !== undefined && !(seats >= 1 && seats <= OPEN_SPACE_MAX.seats)) {
      errors[`space-${i}-seats`] =
        `Seats are a whole number from 1 to ${OPEN_SPACE_MAX.seats}, or empty.`;
    }
  });

  if (d.slots.length === 0) errors.slots = "Add at least one time slot.";
  else if (d.slots.length > OPEN_SPACE_MAX.slots) {
    errors.slots = `An open space holds ${OPEN_SPACE_MAX.slots} time slots at most: run a second day as a second event.`;
  }
  const slotLabels = new Set<string>();
  d.slots.forEach((s, i) => {
    const label = oneLine(s.label);
    if (!label) errors[`slot-${i}-label`] = "Name this slot, such as 10:00.";
    else if (label.length > OPEN_SPACE_MAX.slotLabel) {
      errors[`slot-${i}-label`] = `Keep a slot's name to ${OPEN_SPACE_MAX.slotLabel} characters.`;
    } else if (slotLabels.has(lineKey(label))) {
      errors[`slot-${i}-label`] = "Another slot has this name.";
    }
    slotLabels.add(lineKey(label));
    const start = s.start.trim();
    if (start && !TIME_RE.test(start)) {
      errors[`slot-${i}-start`] = "Use a time such as 10:00, or leave it empty.";
    }
    const minutes = wholeOf(s.minutes);
    if (
      minutes !== undefined &&
      !(minutes >= OPEN_SPACE_MAX.minutesMin && minutes <= OPEN_SPACE_MAX.minutesMax)
    ) {
      errors[`slot-${i}-minutes`] =
        `Minutes are a whole number from ${OPEN_SPACE_MAX.minutesMin} to ${OPEN_SPACE_MAX.minutesMax}, or empty.`;
    }
  });

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const laneIds = (ids: readonly (string | undefined)[], taken: readonly string[] = []) =>
    new Set([...taken, ...ids].filter((id): id is string => !!id && BOARD_LANE_ID_RE.test(id)));
  const spaceIds = laneIds(
    d.spaces.map((s) => s.id),
    d.takenIds?.spaces
  );
  const spaces: OpenSpaceSpace[] = d.spaces.map((s) => {
    let id = s.id && BOARD_LANE_ID_RE.test(s.id) ? s.id : "";
    if (!id) {
      id = nextLaneId("space", spaceIds);
      spaceIds.add(id);
    }
    const seats = wholeOf(s.seats);
    return { id, name: oneLine(s.name), ...(seats !== undefined ? { seats } : {}) };
  });
  const slotIds = laneIds(
    d.slots.map((s) => s.id),
    d.takenIds?.slots
  );
  const slots: OpenSpaceSlot[] = d.slots.map((s) => {
    let id = s.id && BOARD_LANE_ID_RE.test(s.id) ? s.id : "";
    if (!id) {
      id = nextLaneId("slot", slotIds);
      slotIds.add(id);
    }
    const minutes = wholeOf(s.minutes);
    const start = s.start.trim();
    return {
      id,
      label: oneLine(s.label),
      ...(start ? { start } : {}),
      ...(minutes !== undefined ? { minutes } : {}),
    };
  });
  return {
    ok: true,
    values: { title, theme, ...(date ? { date } : {}), spaces, slots },
  };
}
