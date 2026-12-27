/**
 * Undo on the story map: what an action took away goes back to its old
 * place, and what was added or changed since stays. Pure; the page keeps
 * the cards that can't go back yet, because their step or slice was removed
 * too, until that one's own Undo brings the cell back.
 */

import { sameStored } from "@/lib/utils/put-back";
import type {
  StoryMap,
  StoryMapCard,
  StoryMapSlice,
  StoryMapStep,
} from "@/lib/stores/workspace-types";

export type MapRows = Pick<StoryMap, "steps" | "slices">;

/** A card and the place it was in. */
export interface PlacedCard {
  sliceId: string;
  stepId: string;
  card: StoryMapCard;
  index: number;
}

interface Placed<T> {
  row: T;
  index: number;
}

/** What an action took off the map, with the places it was in. */
export interface Removed {
  steps?: readonly Placed<StoryMapStep>[];
  slices?: readonly Placed<StoryMapSlice>[];
  cards?: readonly PlacedCard[];
}

export const placedCards = (slice: StoryMapSlice): PlacedCard[] =>
  Object.entries(slice.cards).flatMap(([stepId, cards]) =>
    cards.map((card, index) => ({ sliceId: slice.id, stepId, card, index }))
  );

const placed = <T>(rows: readonly T[]): Placed<T>[] => rows.map((row, index) => ({ row, index }));

const cardsIn = (slices: readonly StoryMapSlice[], stepId: string) =>
  slices.some((sl) => (sl.cards[stepId] ?? []).length > 0);

/** What `after` lost of `before`. */
export function removedBetween(before: MapRows, after: MapRows): Removed {
  const left = new Set([
    ...after.steps.map((st) => st.id),
    ...after.slices.map((sl) => sl.id),
    ...after.slices.flatMap(placedCards).map((c) => c.card.id),
  ]);
  return {
    steps: placed(before.steps).filter(({ row }) => !left.has(row.id)),
    slices: placed(before.slices).filter(({ row }) => !left.has(row.id)),
    cards: before.slices.flatMap(placedCards).filter(({ card }) => !left.has(card.id)),
  };
}

function withRowsBack<T extends { id: string }>(
  list: readonly T[],
  rows: readonly Placed<T>[]
): T[] {
  const next = [...list];
  for (const { row, index } of rows) {
    if (!next.some((r) => r.id === row.id)) next.splice(Math.min(index, next.length), 0, row);
  }
  return next;
}

/**
 * The map with the removed rows back. Every slice gets a cell for every
 * step. A step, slice or card already on the map stays as it is there;
 * `held` are the cards whose cell is still missing.
 */
export function withRemovedBack(
  map: MapRows,
  { steps: stepsBack = [], slices: slicesBack = [], cards = [] }: Removed
): MapRows & { held: PlacedCard[] } {
  const steps = withRowsBack(map.steps, stepsBack);
  const slices = withRowsBack(
    map.slices,
    // Emptied first: its cards go back through the check below.
    slicesBack.map(({ row, index }) => ({
      row: { ...row, cards: {} as StoryMapSlice["cards"] },
      index,
    }))
  ).map((sl) => ({
    ...sl,
    cards: {
      ...sl.cards,
      ...Object.fromEntries(steps.map((st) => [st.id, [...(sl.cards[st.id] ?? [])]])),
    } as StoryMapSlice["cards"],
  }));
  const onMap = new Set(slices.flatMap(placedCards).map((c) => c.card.id));
  const held: PlacedCard[] = [];
  const wanted = [...slicesBack.flatMap(({ row }) => placedCards(row)), ...cards];
  for (const c of wanted) {
    if (onMap.has(c.card.id)) continue;
    const slice = slices.find((sl) => sl.id === c.sliceId);
    if (!slice || !steps.some((st) => st.id === c.stepId)) {
      held.push(c);
      continue;
    }
    const cell = slice.cards[c.stepId];
    cell.splice(Math.min(c.index, cell.length), 0, c.card);
    onMap.add(c.card.id);
  }
  return { steps, slices, held };
}

/**
 * The map from before Reset again, with what was done since kept: the
 * example's rows Reset put in (`written`) go, except a card or a name that
 * was changed since, and the step and slice a kept card needs. `waiting`
 * are the cards still held from other Undos.
 */
export function withResetUndone(
  map: MapRows,
  before: MapRows,
  written: MapRows,
  waiting: readonly PlacedCard[] = []
): MapRows & { held: PlacedCard[] } {
  const byReset = new Map(written.slices.flatMap(placedCards).map((c) => [c.card.id, c.card]));
  const slices = map.slices.map((sl) => ({
    ...sl,
    cards: Object.fromEntries(
      Object.entries(sl.cards).map(([stepId, cards]) => [
        stepId,
        cards.filter((c) => !sameStored(byReset.get(c.id), c)),
      ])
    ),
  }));
  /** The rows to keep; one Reset only renamed gets its old name back. */
  const kept = <T extends { id: string; name: string }>(
    rows: readonly T[],
    was: readonly T[],
    put: readonly T[],
    holdsCards: (row: T) => boolean
  ): T[] =>
    rows.flatMap((row) => {
      const untouched = put.some((p) => p.id === row.id && p.name === row.name);
      if (!untouched) return [row];
      if (!holdsCards(row)) return [];
      return [{ ...row, name: was.find((w) => w.id === row.id)?.name ?? row.name }];
    });
  const steps = kept(map.steps, before.steps, written.steps, (st) => cardsIn(slices, st.id));
  const gone = map.steps.filter((st) => !steps.some((k) => k.id === st.id));
  return withRemovedBack(
    {
      steps,
      slices: kept(slices, before.slices, written.slices, (sl) => placedCards(sl).length > 0).map(
        (sl) => {
          const cards = { ...sl.cards };
          for (const st of gone) delete cards[st.id];
          return { ...sl, cards };
        }
      ),
    },
    {
      steps: placed(before.steps),
      slices: placed(before.slices),
      cards: [...before.slices.flatMap(placedCards), ...waiting],
    }
  );
}
