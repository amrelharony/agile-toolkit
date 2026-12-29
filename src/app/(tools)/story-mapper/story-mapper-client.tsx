"use client";

import { useEffect, useState, useMemo, useId, type CSSProperties } from "react";
import Link from "@/components/motion/transition-link";
import {
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useDroppable,
  useSensor,
  useSensors,
  closestCorners,
  type Announcements,
  type DragStartEvent,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SonifiedDndContext as DndContext } from "@/lib/sonification/sonified-dnd-context";
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { generateStoryMapperPrompts } from "@/lib/ai-prompts/story-mapper";
import { undoable } from "@/lib/utils/undoable";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Workspace,
  Story,
  StoryMap,
  StoryStatus,
  HandoffLink,
  HandoffRouteId,
} from "@/lib/stores/workspace-types";
import { useBoxWidth } from "@/hooks/use-box-width";
import { withRefinedPutBack } from "@/lib/sprints/story-status";
import { SendToMenuItems, preloadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { EditableName } from "@/components/shared/editable-name";
import { useHistoryLogger, type HistoryLogger } from "@/lib/history/use-history-logger";
import { STORY_MAPPER_ACTIONS } from "@/lib/history/event-actions";
import { plural } from "@/lib/charts/chart-text";
import { InkCircle } from "@/components/ink/ink-circle";
import { Meter } from "@/components/ink/meter";
import { Tally } from "@/components/ink/tally";
import { AMR_BOARD } from "@/lib/mascot/pictures/board";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ExampleNotice,
  LoadExampleButton,
  isExampleId,
} from "@/components/tool-frame/example-data";
import {
  Trash2,
  GripVertical,
  Pencil,
  Map as MapIcon,
  ArrowRightLeft,
  Check,
  Send,
  CalendarRange,
} from "lucide-react";
import { buildExampleSlices, buildExampleSteps } from "./example";
import { toMarkdown, toPlainText, toShareState } from "./markdown";
import { CardEditor, sameCardValues, withCardValues, type CardValues } from "./card-editor";
import { DEFAULT_CARD_COLOR, cardColor, type CardColor } from "./card-colors";
import { InlineAdd } from "./inline-add";
import { CardMark, ReleaseLine, Road, RoadStart, SliceFlag, paperFit } from "./map-art";
import {
  placedCards,
  removedBetween,
  withRemovedBack,
  withResetUndone,
  type MapRows,
  type PlacedCard,
  type Removed,
} from "./put-back";
import {
  estimateKind,
  estimatePoints,
  pointsShort,
  sliceCards,
  sliceSummary,
  sliceTotals,
  storyMapVerdict,
} from "./estimate";
import {
  SM_ID,
  addedLink,
  backlogSource,
  cardsToSend,
  changedSinceSent,
  inBacklog,
  linksAfterSend,
  linksAfterUnsend,
  sendCards,
  sentNoteAfterUpdate,
  sentNoteKeptSeparate,
  storyUpdateFromCard,
  unsendCards,
  withNewSendNoted,
  withSentNote,
  type SentCard,
  type SentNote,
  type SentStoryUpdate,
} from "./backlog";

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

interface StoryCard {
  id: string;
  title: string;
  description: string;
  /** A stored colour id (see ./card-colors), drawn with a theme token. */
  color: string;
  /**
   * Story points as a string (Planning Poker writes back whatever card was
   * agreed). Only numeric values count toward totals; see ./estimate.
   */
  estimate?: string;
  /** Where the card was sent (Planning Poker's queue, the backlog). */
  sentTo?: HandoffLink[];
}

/** stepId -> StoryCard[] */
type StepCards = Record<string, StoryCard[]>;

interface Slice {
  id: string;
  name: string;
  cards: StepCards;
}

interface Step {
  id: string;
  name: string;
}

interface StoryMapState {
  steps: Step[];
  slices: Slice[];
  addStep: (name: string) => void;
  removeStep: (stepId: string) => void;
  renameStep: (stepId: string, name: string) => void;
  addSlice: (name: string) => void;
  removeSlice: (sliceId: string) => void;
  renameSlice: (sliceId: string, name: string) => void;
  addCard: (sliceId: string, stepId: string, title: string) => void;
  updateCard: (sliceId: string, stepId: string, card: StoryCard) => void;
  removeCard: (sliceId: string, stepId: string, cardId: string) => void;
  moveCard: (
    fromSliceId: string,
    fromStepId: string,
    toSliceId: string,
    toStepId: string,
    cardId: string,
    toIndex?: number
  ) => void;
  reset: () => void;
}

/* -------------------------------------------------------------------------- */
/*  Constants                                                                  */
/* -------------------------------------------------------------------------- */

function makeId() {
  return crypto.randomUUID();
}

// The default map is the example map (./example). R5: its ids are fixed, so
// server-render and client-hydrate produce the same DOM; random UUIDs at
// module-eval time produced an SSR/client mismatch on the very first visit
// (before any persisted state existed). User-added rows use makeId(). Maps
// saved before the ids gained their `example-` prefix keep their old ids.
const buildDefaultSteps: () => Step[] = buildExampleSteps;
const buildDefaultSlices: (steps: Step[]) => Slice[] = buildExampleSlices;

/* -------------------------------------------------------------------------- */
/*  Store                                                                      */
/* -------------------------------------------------------------------------- */

// The story map is a singleton synced workspace document (was an isolated
// localStorage zustand store), so MCP-written maps round-trip into the UI.
// `useStoryMapStore` preserves the prior store's API — including selector
// access (e.g. useStoryMapStore((s) => s.addCard)) — and the mutator bodies
// below keep the original store's shape: `set` is a shim that merges a partial
// onto the synced doc. SM_ID (./backlog) MUST match the one in
// src/lib/actions/tools/story-mapper.ts.

function defaultStoryMap(): StoryMap {
  const steps = buildDefaultSteps();
  return { id: SM_ID, steps, slices: buildDefaultSlices(steps) };
}

function currentStoryMap(): StoryMap {
  return (
    (useWorkspaceStore.getState().storyMaps ?? []).find((m) => m.id === SM_ID) ?? defaultStoryMap()
  );
}

/** zustand-like `set` over the synced StoryMap doc: accepts a partial or an
 *  updater returning a partial; merges onto the freshest doc (id preserved).
 *  Reading freshest via getState() avoids clobbering on rapid sequential
 *  mutations. Lets the mutator bodies stay identical to the original store. */
function set(updater: Partial<StoryMap> | ((s: StoryMap) => Partial<StoryMap>)): void {
  const cur = currentStoryMap();
  const partial = typeof updater === "function" ? updater(cur) : updater;
  useWorkspaceStore.getState().upsertStoryMap({ ...cur, ...partial });
}

// Steps, slices and cards are created with the name the user typed (see
// ./inline-add): the map no longer fills with "New Step" placeholders.
const storyMapApi: Omit<StoryMapState, "steps" | "slices"> = {
  addStep: (name) =>
    set((s) => {
      const newStep: Step = { id: makeId(), name };
      return {
        steps: [...s.steps, newStep],
        slices: s.slices.map((sl) => ({
          ...sl,
          cards: { ...sl.cards, [newStep.id]: [] },
        })),
      };
    }),

  removeStep: (stepId) =>
    set((s) => {
      if (s.steps.length <= 1) return s;
      return {
        steps: s.steps.filter((st) => st.id !== stepId),
        slices: s.slices.map((sl) => {
          const cards = { ...sl.cards };
          delete cards[stepId];
          return { ...sl, cards };
        }),
      };
    }),

  renameStep: (stepId, name) =>
    set((s) => ({
      steps: s.steps.map((st) => (st.id === stepId ? { ...st, name } : st)),
    })),

  addSlice: (name) =>
    set((s) => {
      const emptyCards: StepCards = {};
      for (const st of s.steps) emptyCards[st.id] = [];
      return {
        slices: [...s.slices, { id: makeId(), name, cards: emptyCards }],
      };
    }),

  removeSlice: (sliceId) =>
    set((s) => {
      if (s.slices.length <= 1) return s;
      return { slices: s.slices.filter((sl) => sl.id !== sliceId) };
    }),

  renameSlice: (sliceId, name) =>
    set((s) => ({
      slices: s.slices.map((sl) => (sl.id === sliceId ? { ...sl, name } : sl)),
    })),

  addCard: (sliceId, stepId, title) =>
    set((s) => ({
      slices: s.slices.map((sl) => {
        if (sl.id !== sliceId) return sl;
        const existing = sl.cards[stepId] ?? [];
        const newCard: StoryCard = {
          id: makeId(),
          title,
          description: "",
          color: DEFAULT_CARD_COLOR,
        };
        return {
          ...sl,
          cards: { ...sl.cards, [stepId]: [...existing, newCard] },
        };
      }),
    })),

  updateCard: (sliceId, stepId, card) =>
    set((s) => ({
      slices: s.slices.map((sl) => {
        if (sl.id !== sliceId) return sl;
        return {
          ...sl,
          cards: {
            ...sl.cards,
            [stepId]: (sl.cards[stepId] ?? []).map((c) => (c.id === card.id ? card : c)),
          },
        };
      }),
    })),

  removeCard: (sliceId, stepId, cardId) =>
    set((s) => ({
      slices: s.slices.map((sl) => {
        if (sl.id !== sliceId) return sl;
        return {
          ...sl,
          cards: {
            ...sl.cards,
            [stepId]: (sl.cards[stepId] ?? []).filter((c) => c.id !== cardId),
          },
        };
      }),
    })),

  moveCard: (fromSliceId, fromStepId, toSliceId, toStepId, cardId, toIndex) =>
    set((s) => {
      // Same-cell reorders need NO index adjustment: removing the card first
      // already shifts everything after it left by one, so splicing at the
      // raw over-index reproduces dnd-kit's arrayMove semantics — i.e. the
      // exact ordering the sortable preview showed during the drag. A prior
      // "decrement when source precedes target" correction here made every
      // downward drop land one slot above the preview.
      let movedCard: StoryCard | null = null;
      const slices = s.slices.map((sl) => {
        if (sl.id !== fromSliceId) return sl;
        const fromCards = sl.cards[fromStepId] ?? [];
        const idx = fromCards.findIndex((c) => c.id === cardId);
        if (idx === -1) return sl;
        movedCard = fromCards[idx];
        return {
          ...sl,
          cards: {
            ...sl.cards,
            [fromStepId]: fromCards.filter((c) => c.id !== cardId),
          },
        };
      });

      if (!movedCard) return s;

      const card = movedCard as StoryCard;
      return {
        slices: slices.map((sl) => {
          if (sl.id !== toSliceId) return sl;
          const toCards = [...(sl.cards[toStepId] ?? [])];
          const insertAt = toIndex !== undefined ? toIndex : toCards.length;
          toCards.splice(insertAt, 0, card);
          return {
            ...sl,
            cards: { ...sl.cards, [toStepId]: toCards },
          };
        }),
      };
    }),

  reset: () => {
    const steps = buildDefaultSteps();
    const slices = buildDefaultSlices(steps);
    set({ steps, slices });
  },
};

/**
 * Record where a card was sent, on the freshest map. Returns the link the
 * write added (a send), or undefined (an Undo). A backlog link it adds notes
 * what the card held, so a later edit shows as "Changed since sent".
 */
function setCardLinks(
  cardId: string,
  update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
): HandoffLink | undefined {
  let added: HandoffLink | undefined;
  set((s) => ({
    slices: s.slices.map((sl) => {
      const stepId = Object.keys(sl.cards).find((k) =>
        (sl.cards[k] ?? []).some((c) => c.id === cardId)
      );
      if (!stepId) return sl;
      return {
        ...sl,
        cards: {
          ...sl.cards,
          [stepId]: sl.cards[stepId].map((c) => {
            if (c.id !== cardId) return c;
            const sentTo = update(c.sentTo);
            added = addedLink(c.sentTo, sentTo);
            return { ...c, sentTo: withNewSendNoted(c, added, sentTo) };
          }),
        },
      };
    }),
  }));
  return added;
}

/**
 * Record several cards' sends (or their Undo) in one write, so a slice sent
 * to the backlog is one map update and one Undo.
 */
function setLinksFor(
  sent: ReadonlyMap<string, SentCard>,
  next: (card: StoryCard, s: SentCard) => HandoffLink[]
): void {
  set((s) => ({
    slices: s.slices.map((sl) => ({
      ...sl,
      cards: Object.fromEntries(
        Object.entries(sl.cards).map(([stepId, cards]) => [
          stepId,
          cards.map((c) => {
            const done = sent.get(c.id);
            return done ? { ...c, sentTo: next(c, done) } : c;
          }),
        ])
      ),
    })),
  }));
}

/**
 * "Send to backlog" for a whole slice: a backlog story per card, with its
 * points, skipping cards already there and example cards. One Undo takes
 * every story back off the backlog and drops the links. Returns how many
 * cards went.
 */
function sendSliceToBacklog(sliceId: string): number {
  const cur = currentStoryMap();
  const slice = cur.slices.find((sl) => sl.id === sliceId);
  if (!slice) return 0;
  const cards = cardsToSend(slice, cur.steps);
  if (cards.length === 0) return 0;
  let sent: Map<string, SentCard> = new Map();
  undoable({
    label: `Added ${plural(cards.length, "story", "stories")} to the backlog`,
    description: `From “${shortName(slice.name)}”`,
    apply: () => {
      sent = sendCards(cards, new Date().toISOString());
      setLinksFor(sent, linksAfterSend);
    },
    revert: () => {
      unsendCards(sent);
      setLinksFor(sent, linksAfterUnsend);
    },
  });
  return cards.length;
}

/** The card with this id, wherever it sits on the freshest map. */
function findCard(cardId: string): StoryCard | undefined {
  for (const sl of currentStoryMap().slices) {
    for (const cards of Object.values(sl.cards)) {
      const card = cards.find((c) => c.id === cardId);
      if (card) return card;
    }
  }
  return undefined;
}

const STARTED_PHRASE: Partial<Record<StoryStatus, string>> = {
  in_progress: "in progress",
  review: "in review",
  done: "done",
};

/** Why "Update story" left the story's title or points alone, for its toast. */
function keptNote(update: SentStoryUpdate, story: Story): string | undefined {
  const notes: string[] = [];
  if (update.titleKept) {
    notes.push(
      `It keeps the title “${shortName(story.title, 30)}”: the story was renamed after the card was sent.`
    );
  }
  if (update.pointsKept) {
    const points =
      story.points === undefined ? "Its points stay unset" : `Its ${story.points} points stay`;
    notes.push(
      update.pointsKept === "started"
        ? `${points}: the story is already ${STARTED_PHRASE[story.status] ?? "started"}.`
        : update.pointsKept === "changed"
          ? `${points}: the story was re-estimated after the card was sent.`
          : `${points}: the card has no points to give.`
    );
  }
  return notes.length > 0 ? notes.join(" ") : undefined;
}

/**
 * "Update story" for a card changed since it was sent: its backlog story
 * takes what changed on the card since (storyUpdateFromCard: never a field
 * the story changed since too, nor the points of a story whose work has
 * started). The link notes what the story now holds of the card's, and the
 * card as it is (sentNoteAfterUpdate), so a field kept stays "sent" as it
 * was and a later Update story can still carry it. Undo puts back the
 * fields it wrote, and the link's note. False when the card no longer
 * differs or its story is gone.
 */
function updateSentStory(cardId: string): boolean {
  const card = findCard(cardId);
  const link = card && changedSinceSent(card);
  if (!card || !link?.sent) return false;
  const before = useWorkspaceStore.getState().stories.find((st) => st.id === link.targetId);
  if (!before) return false;
  const update = storyUpdateFromCard(card, before, link.sent);
  const { story, wrote } = update;
  const wroteAny = wrote.title || wrote.points;
  const note = keptNote(update, before);
  const name = shortName(story.title);
  const after = sentNoteAfterUpdate(card, story, link.sent);
  const prior: SentNote = { sent: link.sent, seen: link.seen };
  // The refinedAt the write leaves, for the Undo to take back.
  let stamp: string | undefined;
  undoable({
    label: wroteAny
      ? `Updated “${name}” in the backlog`
      : note
        ? `Kept “${name}” as it is in the backlog`
        : `“${name}” in the backlog already matches the card`,
    description: note,
    apply: () => {
      if (wroteAny) {
        useWorkspaceStore.getState().upsertStory(story);
        stamp = useWorkspaceStore.getState().stories.find((st) => st.id === story.id)?.refinedAt;
      }
      setCardLinks(card.id, (links) => withSentNote(links, link.targetId, after));
    },
    revert: () => {
      const cur = wroteAny
        ? useWorkspaceStore.getState().stories.find((st) => st.id === before.id)
        : undefined;
      if (cur) {
        // Only what the update wrote goes back: a later edit to the rest stays,
        // and so does a later title or estimate.
        const restored: Story = { ...cur };
        if (wrote.title && cur.title === story.title) restored.title = before.title;
        if (wrote.points && cur.points === story.points) {
          if (before.points === undefined) delete restored.points;
          else restored.points = before.points;
        }
        useWorkspaceStore
          .getState()
          .upsertStory(withRefinedPutBack(restored, stamp, before.refinedAt));
      }
      setCardLinks(card.id, (links) => withSentNote(links, link.targetId, prior));
    },
  });
  return true;
}

/**
 * "Keep separate" for a card changed since it was sent: the story stays as
 * it is, and so does what the link says it took; the link notes the card
 * as it is now, so the card stops asking until it changes again. False
 * when there is nothing to keep apart.
 */
function keepSentCardSeparate(cardId: string): boolean {
  const card = findCard(cardId);
  const link = card && changedSinceSent(card);
  if (!card || !link) return false;
  const note = sentNoteKeptSeparate(card, link);
  setCardLinks(card.id, (links) => withSentNote(links, link.targetId, note));
  return true;
}

/**
 * A card can be queued for Planning Poker or put on the backlog on its own.
 * Example cards only go to the Poker queue: the backlog is real work, and
 * "Clear example" couldn't take the stories back.
 */
const CARD_ROUTES: readonly HandoffRouteId[] = ["poker-queue", "backlog-story"];
const EXAMPLE_CARD_ROUTES: readonly HandoffRouteId[] = ["poker-queue"];
const CARD_ROUTE_LABELS = {
  "poker-queue": "Estimate in Planning Poker",
  "backlog-story": "Add to the backlog",
} as const;

/* -- Undo helpers ---------------------------------------------------------- */
// Put a removed card, step or slice back where it was. Each reads the freshest
// doc and does nothing if the item is already back, so a toast Undo can never
// duplicate it.

/** A name short enough for a one-line toast. */
function shortName(name: string, max = 40): string {
  const t = name.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * Cards an Undo couldn't put back yet: their slice or step had been removed
 * too. They go in as soon as that one's own Undo brings the cell back,
 * whichever Undo is pressed first.
 */
let heldCards: PlacedCard[] = [];

function putBack(removed: Removed) {
  const { held, ...map } = withRemovedBack(currentStoryMap(), {
    ...removed,
    cards: [...(removed.cards ?? []), ...heldCards],
  });
  heldCards = held;
  set(map);
}

/* -- Example map ----------------------------------------------------------- */

/**
 * Put the example map in front of the (card-less) steps and slices already
 * there, so nothing the user named is lost: "Load an example" only shows
 * while the map has no stories.
 */
function loadExampleMap() {
  const cur = currentStoryMap();
  const exSteps = buildExampleSteps();
  const exSlices = buildExampleSlices(exSteps);
  const steps = [...exSteps, ...cur.steps.filter((st) => !exSteps.some((e) => e.id === st.id))];
  const withCells = (sl: Slice): Slice => ({
    ...sl,
    cards: Object.fromEntries(steps.map((st) => [st.id, sl.cards[st.id] ?? []])),
  });
  set({
    steps,
    slices: [...exSlices, ...cur.slices.filter((sl) => !exSlices.some((e) => e.id === sl.id))].map(
      withCells
    ),
  });
}

/**
 * The map without its example rows: every example card, then each example
 * step or slice left with no stories. A step or slice holding the user's own
 * cards stays, whatever its id. Can leave the map with no steps or slices,
 * which is its empty state.
 */
function withoutExample(map: { steps: Step[]; slices: Slice[] }): {
  steps: Step[];
  slices: Slice[];
} {
  const slices = map.slices.map((sl) => ({
    ...sl,
    cards: Object.fromEntries(
      Object.entries(sl.cards).map(([stepId, cards]) => [
        stepId,
        cards.filter((c) => !isExampleId(c.id)),
      ])
    ),
  }));
  const steps = map.steps.filter(
    (st) => !isExampleId(st.id) || slices.some((sl) => (sl.cards[st.id] ?? []).length > 0)
  );
  const removedSteps = map.steps.filter((st) => !steps.includes(st)).map((st) => st.id);
  return {
    steps,
    slices: slices
      .filter((sl) => !isExampleId(sl.id) || steps.some((st) => (sl.cards[st.id] ?? []).length > 0))
      .map((sl) => {
        const cards = { ...sl.cards };
        for (const id of removedSteps) delete cards[id];
        return { ...sl, cards };
      }),
  };
}

// Selector-overload hook mirroring the prior zustand store: callable bare
// (returns the full state) or with a selector (returns the selected slice).
// steps/slices come from the reactive synced doc; the mutators are stable
// module functions, so selector identities are stable across renders.
function useStoryMapStore(): StoryMapState;
function useStoryMapStore<T>(selector: (s: StoryMapState) => T): T;
function useStoryMapStore<T>(selector?: (s: StoryMapState) => T): T | StoryMapState {
  const doc = useWorkspaceStore(
    useShallow((ws) => (ws.storyMaps ?? []).find((m) => m.id === SM_ID))
  );
  const cur = doc ?? defaultStoryMap();
  const full: StoryMapState = { steps: cur.steps, slices: cur.slices, ...storyMapApi };
  return selector ? selector(full) : full;
}

/* -------------------------------------------------------------------------- */
/*  EditableName moved to @/components/shared/editable-name; the card editor  */
/*  (edit in place, was a dialog) lives in ./card-editor                       */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/*  DraggableCard                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Encodes the drag id as "sliceId::stepId::cardId". The sentinel
 * `__cell__` is used as cardId for the empty-cell droppable so we can drop
 * into a step that contains no cards.
 */
const EMPTY_CELL_SENTINEL = "__cell__";

function encodeDragId(sliceId: string, stepId: string, cardId: string) {
  return `${sliceId}::${stepId}::${cardId}`;
}

function encodeCellDropId(sliceId: string, stepId: string) {
  return `${sliceId}::${stepId}::${EMPTY_CELL_SENTINEL}`;
}

function decodeDragId(id: string) {
  const parts = id.split("::");
  return { sliceId: parts[0], stepId: parts[1], cardId: parts[2] };
}

/** moveCard's signature, passed down so menu moves are logged like drags. */
type MoveCardFn = StoryMapState["moveCard"];

/** The page's history logger, passed down so a card's edits, sends and deletes are logged. */
type LogFn = HistoryLogger["log"];

/**
 * Non-drag alternative to drag and drop (WCAG 2.5.7): move a card up or
 * down within its cell, or to the end of any other cell, from a menu.
 */
function CardMoveMenu({
  card,
  sliceId,
  stepId,
  index,
  count,
  onMove,
  log,
}: {
  card: StoryCard;
  sliceId: string;
  stepId: string;
  index: number;
  count: number;
  onMove: MoveCardFn;
  log: LogFn;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-card-move={card.id}
          className="min-touch-coarse p-1 rounded text-sub hover:text-accent hover:bg-accent/10 transition-colors inline-flex items-center justify-center"
          // The menu sends the card (Planning Poker, the backlog) as well as moving it.
          title="Send or move"
          aria-label={`Send or move ${card.title}`}
          // The menu's send items load as a pointer or focus gets here.
          onPointerEnter={preloadSendToMenuItems}
          onFocus={preloadSendToMenuItems}
        >
          <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      {/* The step and slice names in it can be long: they wrap instead of being cut. */}
      <DropdownMenuContent align="end" className="[overflow-wrap:anywhere]">
        <CardMoveMenuItems
          card={card}
          sliceId={sliceId}
          stepId={stepId}
          index={index}
          count={count}
          onMove={onMove}
          log={log}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Mounted only while the menu is open, so cards don't subscribe to the map. */
function CardMoveMenuItems({
  card,
  sliceId,
  stepId,
  index,
  count,
  onMove,
  log,
}: {
  card: StoryCard;
  sliceId: string;
  stepId: string;
  index: number;
  count: number;
  onMove: MoveCardFn;
  log: LogFn;
}) {
  const steps = useStoryMapStore((s) => s.steps);
  const slices = useStoryMapStore((s) => s.slices);
  const uid = useId();

  const move = (toSliceId: string, toStepId: string, toIndex?: number) => {
    onMove(sliceId, stepId, toSliceId, toStepId, card.id, toIndex);
    // A move to another cell remounts the card there and unmounts this
    // menu: return focus to the moved card's menu button, not <body>.
    requestAnimationFrame(() => {
      Array.from(document.querySelectorAll<HTMLElement>("[data-card-move]"))
        .find((el) => el.dataset.cardMove === card.id)
        ?.focus();
    });
  };

  return (
    <>
      <SendToMenuItems
        routes={isExampleId(card.id) ? EXAMPLE_CARD_ROUTES : CARD_ROUTES}
        itemLabels={CARD_ROUTE_LABELS}
        // The backlog keeps the card's points; Poker's queue ignores them.
        item={backlogSource(card)}
        sentTo={card.sentTo}
        onLinksChange={(update) => {
          const sent = setCardLinks(card.id, update);
          if (sent) log(STORY_MAPPER_ACTIONS.CARDS_SENT, { route: sent.route, count: 1 });
        }}
      />
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={index === 0} onSelect={() => move(sliceId, stepId, index - 1)}>
        Move up
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={index >= count - 1}
        onSelect={() => move(sliceId, stepId, index + 1)}
      >
        Move down
      </DropdownMenuItem>
      {slices.map((sl, i) => (
        <DropdownMenuGroup key={sl.id} aria-labelledby={`${uid}-${i}`}>
          <DropdownMenuSeparator />
          <DropdownMenuLabel id={`${uid}-${i}`} className="text-xs text-sub">
            Move to {sl.name}
          </DropdownMenuLabel>
          {steps.map((st) => (
            <DropdownMenuItem
              key={st.id}
              disabled={sl.id === sliceId && st.id === stepId}
              onSelect={() => move(sl.id, st.id)}
            >
              {st.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      ))}
    </>
  );
}

function DraggableCard({
  card,
  sliceId,
  stepId,
  index,
  count,
  onMove,
  log,
}: {
  card: StoryCard;
  sliceId: string;
  stepId: string;
  index: number;
  count: number;
  onMove: MoveCardFn;
  log: LogFn;
}) {
  // BUG-RD3-story-mapper-1: scope each selector to a single action, so a
  // card doesn't re-render whenever ANY card, step or slice changes (that
  // re-render blurred open EditableName inputs when a sibling was dragged).
  const removeCard = useStoryMapStore((s) => s.removeCard);
  const updateCard = useStoryMapStore((s) => s.updateCard);
  const [editing, setEditing] = useState(false);
  const dragId = encodeDragId(sliceId, stepId, card.id);

  const deleteCard = () => {
    // The card's buttons go with it: focus the next card in the cell (else
    // the previous one), or the cell's "Add card" once it's empty.
    const cell = currentStoryMap().slices.find((sl) => sl.id === sliceId)?.cards[stepId] ?? [];
    const at = cell.findIndex((c) => c.id === card.id);
    const neighbour = at >= 0 ? (cell[at + 1] ?? cell[at - 1]) : undefined;
    undoable({
      label: `Deleted “${shortName(card.title)}”`,
      apply: () => {
        removeCard(sliceId, stepId, card.id);
        log(STORY_MAPPER_ACTIONS.CARD_REMOVED, { cardId: card.id });
      },
      revert: () => putBack({ cards: [{ sliceId, stepId, card, index }] }),
    });
    focusSoon(() =>
      neighbour ? byData("card-edit", neighbour.id) : byData("inline-add", cellKey(sliceId, stepId))
    );
  };

  const save = (values: CardValues) => {
    setEditing(false);
    if (!sameCardValues(card, values)) {
      updateCard(sliceId, stepId, withCardValues(card, values));
      log(STORY_MAPPER_ACTIONS.CARD_EDITED, { cardId: card.id });
    }
    focusCardEdit(card.id);
  };
  const cancel = () => {
    setEditing(false);
    focusCardEdit(card.id);
  };

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: dragId,
    // The editor's fields take the keyboard; the card can't be picked up meanwhile.
    disabled: editing,
  });

  // Position only: colour comes from theme tokens (./card-colors).
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };
  const color = cardColor(card.color);

  if (editing) {
    return (
      <div ref={setNodeRef} style={style}>
        <CardEditor card={card} onSave={save} onCancel={cancel} />
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn("ink-note group relative p-2.5 text-sm cursor-default", color.note)}
    >
      <CardStrip color={color} />
      {/* Drag handle — stays visible on touch devices since hover doesn't exist.
          It is the drag activator: focusable, and it gets both the sortable
          attributes and the listeners, so the KeyboardSensor (Space to pick
          up, arrows to move, Space to drop) receives its keydown. */}
      <button
        type="button"
        ref={setActivatorNodeRef}
        data-card-grip={card.id}
        {...attributes}
        {...listeners}
        className="print:hidden min-touch-coarse absolute left-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-sub hover:text-sub cursor-grab active:cursor-grabbing touch-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity"
        aria-label={`Drag ${card.title}`}
      >
        <GripVertical
          className="w-4 h-4 [@media(pointer:coarse)]:w-5 [@media(pointer:coarse)]:h-5"
          aria-hidden="true"
        />
      </button>

      {/* On paper there is nothing to press: the words take the buttons' room. */}
      <div className="pl-5 pr-8 [@media(pointer:coarse)]:pl-7 [@media(pointer:coarse)]:pr-0 print:!pl-0.5 print:!pr-0">
        {/* Colour mark + title */}
        <div className="flex items-start gap-1.5">
          <CardMark shape={color.shape} tone={color.ink} className="mt-[3px]" />
          <span className="min-w-0 font-medium text-text leading-snug line-clamp-2 print:line-clamp-none pointer-coarse:line-clamp-4">
            {card.title}
          </span>
        </div>
        {card.description && (
          <p className="mt-1 text-xs text-sub line-clamp-2 pl-[18px] print:line-clamp-none pointer-coarse:line-clamp-4">
            {card.description}
          </p>
        )}
        <CardMeta card={card} />
        <SentDrift card={card} log={log} />
      </div>

      {/* Action buttons: top-right on hover with a mouse. On touch they always
          show, 44 px each, so they get a row of their own: over the card they
          covered its title. The card's own colour behind them keeps a title
          that runs that far from showing through. */}
      <div className="print:hidden absolute top-1 right-1 flex gap-0.5 rounded bg-inherit [@media(pointer:coarse)]:static [@media(pointer:coarse)]:justify-end opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity">
        <button
          type="button"
          data-card-edit={card.id}
          className="min-touch-coarse p-1 rounded text-sub hover:text-accent hover:bg-accent/10 transition-colors inline-flex items-center justify-center"
          title="Edit"
          onClick={() => setEditing(true)}
          aria-label={`Edit ${card.title}`}
        >
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <CardMoveMenu
          card={card}
          sliceId={sliceId}
          stepId={stepId}
          index={index}
          count={count}
          onMove={onMove}
          log={log}
        />
        <button
          type="button"
          onClick={deleteCard}
          className="btn-danger-ghost min-touch-coarse p-1 rounded inline-flex items-center justify-center"
          title="Delete card"
          aria-label={`Delete ${card.title}`}
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** The element whose `data-<name>` is `value`; ids go in no selector, so need no escaping. */
function byData(name: string, value: string): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-${name}]`)).find(
    (el) => el.getAttribute(`data-${name}`) === value
  );
}

/**
 * Focus what `find` returns once React has re-rendered. Closing an editor,
 * deleting a card, step or slice, or sending a slice unmounts the focused
 * control, and focus would otherwise drop to <body>.
 */
function focusSoon(find: () => HTMLElement | null | undefined) {
  requestAnimationFrame(() => find()?.focus());
}

/** After the editor closes, put focus back on the card's Edit button, not <body>. */
function focusCardEdit(cardId: string) {
  focusSoon(() => byData("card-edit", cardId));
}

/** A header's first control (its name), for focus after a neighbouring step or slice goes. */
function focusHeader(kind: "step" | "slice", id: string) {
  focusSoon(() => byData(`${kind}-header`, id)?.querySelector<HTMLElement>("button"));
}

/** Names a cell's "Add card" button, for focus once the cell's last card is deleted. */
const cellKey = (sliceId: string, stepId: string) => `${sliceId}::${stepId}`;

/** "5 pts" with the number ringed, as the points stand in a story card's corner. */
function Points({ label }: { label: string }) {
  const [n, unit] = label.split(" ");
  // A long one ("0.125") doesn't fit in the ring.
  if (n.length > 3) return <span className="font-data">{label}</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <InkCircle seed={n.length + 1} className={cn("font-data text-xs", n.length > 2 && "h-9 w-9")}>
        {n}
      </InkCircle>
      <span className="font-data text-sub"> {unit}</span>
    </span>
  );
}

/** The card's colour, painted down its left edge. */
function CardStrip({ color }: { color: CardColor }) {
  return (
    <span
      className={cn("absolute inset-y-0 left-0 w-1.5 rounded-l-[2px]", color.dot)}
      aria-hidden="true"
    />
  );
}

/** The card's estimate and whether it's on the backlog. */
function CardMeta({ card }: { card: StoryCard }) {
  const kind = estimateKind(card.estimate);
  const backlog = inBacklog(card);
  if (kind === "none" && !backlog) return null;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 pl-[18px]">
      {kind === "points" && (
        <span className="inline-flex items-center text-xs" title="Estimate in story points">
          <span className="sr-only">Estimate: </span>
          <Points label={pointsShort(estimatePoints(card.estimate) as number)} />
        </span>
      )}
      {kind === "custom" && (
        <span
          className="inline-flex items-center gap-1 rounded border border-border bg-surface px-1.5 text-xs font-data text-sub"
          title="Custom estimate, not in points: kept, not counted in the slice total"
        >
          <span className="sr-only">Estimate: </span>
          {card.estimate}
          <span className="font-sans">custom</span>
        </span>
      )}
      {backlog && (
        <span className="ink-stamp inline-flex items-center gap-0.5 text-success">
          <Check className="h-3 w-3" aria-hidden="true" />
          In backlog
        </span>
      )}
    </p>
  );
}

/**
 * Under a card sent to the backlog whose title or points changed since:
 * nothing carried the change to its story, which was made from what was
 * sent. "Sent as" names what the story took. Update story copies what
 * changed on the card over (not a field the story changed since too, nor
 * the points of a story already started; its toast says which stayed);
 * Keep separate leaves the story as it is. Either way the card stops asking
 * until it changes again, and a later Update story can still carry a field
 * kept.
 */
function SentDrift({ card, log }: { card: StoryCard; log: LogFn }) {
  const link = changedSinceSent(card);
  if (!link?.sent) return null;
  const was = link.sent;
  const choose = (done: boolean, action: string) => {
    if (done) log(action, { cardId: card.id });
    focusCardEdit(card.id);
  };
  const button =
    "print:hidden min-touch-coarse rounded px-1 py-0.5 text-sub underline underline-offset-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <div className="mt-1 pl-[18px] text-xs">
      <p className="text-warning">Changed since sent</p>
      <p className="text-sub">
        Sent as “{shortName(was.title, 30)}”,{" "}
        {was.points === undefined ? "no points" : pointsShort(was.points)}.
      </p>
      <div className="mt-0.5 flex flex-wrap gap-x-1">
        <button
          type="button"
          className={button}
          onClick={() => choose(updateSentStory(card.id), STORY_MAPPER_ACTIONS.SENT_STORY_UPDATED)}
        >
          Update story<span className="sr-only">: {card.title}</span>
        </button>
        <button
          type="button"
          className={button}
          onClick={() =>
            choose(keepSentCardSeparate(card.id), STORY_MAPPER_ACTIONS.SENT_CARD_KEPT_SEPARATE)
          }
        >
          Keep separate<span className="sr-only">: {card.title}</span>
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  StaticCard (used in DragOverlay)                                          */
/* -------------------------------------------------------------------------- */

function StaticCard({ card }: { card: StoryCard }) {
  const color = cardColor(card.color);
  return (
    // Off the wall and in the hand: tilted, its shadow further away.
    <div className={cn("ink-note relative rotate-2 p-2.5 pl-7 text-sm shadow-xl", color.note)}>
      <CardStrip color={color} />
      <div className="flex items-start gap-1.5">
        <CardMark shape={color.shape} tone={color.ink} className="mt-[3px]" />
        <span className="min-w-0 font-medium text-text leading-snug">{card.title}</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  CellDropZone                                                              */
/* -------------------------------------------------------------------------- */

/** The droppable container for a single (slice, step) cell */
function CellDropZone({
  sliceId,
  stepId,
  cellName,
  cards,
  onMove,
  onAdd,
  log,
}: {
  sliceId: string;
  stepId: string;
  /** "Discover, MVP": names the cell's add field for screen readers. */
  cellName: string;
  cards: StoryCard[];
  onMove: MoveCardFn;
  onAdd: (title: string) => void;
  log: LogFn;
}) {
  // Memoize: SortableContext reinitializes on identity change of items.
  const sortableIds = useMemo(
    () => cards.map((c) => encodeDragId(sliceId, stepId, c.id)),
    [cards, sliceId, stepId]
  );
  // Register the cell itself as droppable so a card can be dragged INTO an
  // empty step (or to the bottom of a non-empty step). Without this, only
  // existing cards were valid drop targets and empty cells were unreachable.
  const { setNodeRef, isOver } = useDroppable({
    id: encodeCellDropId(sliceId, stepId),
  });

  return (
    <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
      <div
        ref={setNodeRef}
        className={`min-h-[40px] space-y-1.5 rounded transition-colors ${
          isOver && cards.length === 0 ? "bg-accent/5 ring-1 ring-accent/30" : ""
        }`}
      >
        {cards.map((card, i) => (
          <DraggableCard
            key={card.id}
            card={card}
            sliceId={sliceId}
            stepId={stepId}
            index={i}
            count={cards.length}
            onMove={onMove}
            log={log}
          />
        ))}
      </div>
      <InlineAdd
        className="mt-1.5"
        triggerClassName="mt-1.5 h-8 w-full justify-start px-1.5"
        triggerLabel="Add card"
        triggerAriaLabel={`Add card to ${cellName}`}
        triggerKey={cellKey(sliceId, stepId)}
        fieldLabel={`New story in ${cellName}`}
        placeholder="Story title, then Enter"
        requiredMessage="Type a story title first."
        onAdd={onAdd}
      />
    </SortableContext>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main Component                                                             */
/* -------------------------------------------------------------------------- */

/** What a narrow board holds beside a step: the slice names, its padding and its border. */
const NARROW_BESIDE = 120 + 24 + 2;

export function StoryMapperClient() {
  const {
    steps,
    slices,
    addStep: addStepRaw,
    removeStep: removeStepRaw,
    renameStep: renameStepRaw,
    addSlice: addSliceRaw,
    removeSlice: removeSliceRaw,
    renameSlice: renameSliceRaw,
    addCard: addCardRaw,
    moveCard: moveCardRaw,
    reset: resetRaw,
  } = useStoryMapStore();
  const { log } = useHistoryLogger("story-mapper");
  // Subscribed so "In backlog" marks and the slices' send counts follow a
  // story deleted from the backlog elsewhere (the links read stories fresh).
  useWorkspaceStore((s) => s.stories);

  const addStep: typeof addStepRaw = (...args) => {
    addStepRaw(...args);
    log(STORY_MAPPER_ACTIONS.STEP_ADDED, {});
  };
  const addCard: typeof addCardRaw = (...args) => {
    addCardRaw(...args);
    log(STORY_MAPPER_ACTIONS.CARD_ADDED, {});
  };
  const renameStep: typeof renameStepRaw = (id, name) => {
    renameStepRaw(id, name);
    log(STORY_MAPPER_ACTIONS.STEP_RENAMED, { stepId: id, name });
  };
  const renameSlice: typeof renameSliceRaw = (id, name) => {
    renameSliceRaw(id, name);
    log(STORY_MAPPER_ACTIONS.SLICE_RENAMED, { sliceId: id, name });
  };
  // Removing a step takes its cards in every slice with it; Undo puts the
  // step back at its position with those cards.
  const removeStep: typeof removeStepRaw = (id) => {
    const index = steps.findIndex((s) => s.id === id);
    const step = steps[index];
    if (!step) return;
    const cards = slices.flatMap(placedCards).filter((c) => c.stepId === id);
    const cardCount = cards.length;
    undoable({
      label:
        `Removed step “${shortName(step.name)}”` +
        (cardCount > 0 ? ` and ${cardCount} card${cardCount === 1 ? "" : "s"}` : ""),
      apply: () => {
        removeStepRaw(id);
        log(STORY_MAPPER_ACTIONS.STEP_REMOVED, { stepId: id, name: step.name });
      },
      revert: () => putBack({ steps: [{ row: step, index }], cards }),
    });
    // Its Remove button goes with it: focus the next step's header (else the previous one's).
    const neighbour = steps[index + 1] ?? steps[index - 1];
    if (neighbour) focusHeader("step", neighbour.id);
  };
  const addSlice: typeof addSliceRaw = (...args) => {
    addSliceRaw(...args);
    log(STORY_MAPPER_ACTIONS.SLICE_ADDED, {});
  };
  const removeSlice: typeof removeSliceRaw = (id) => {
    const index = slices.findIndex((s) => s.id === id);
    const slice = slices[index];
    if (!slice) return;
    undoable({
      label: `Removed slice “${shortName(slice.name)}”`,
      apply: () => {
        removeSliceRaw(id);
        log(STORY_MAPPER_ACTIONS.SLICE_REMOVED, { sliceId: id, name: slice.name });
      },
      revert: () => putBack({ slices: [{ row: slice, index }] }),
    });
    const neighbour = slices[index + 1] ?? slices[index - 1];
    if (neighbour) focusHeader("slice", neighbour.id);
  };
  const moveCard: typeof moveCardRaw = (...args) => {
    moveCardRaw(...args);
    log(STORY_MAPPER_ACTIONS.CARD_MOVED, {});
  };
  const reset = () => {
    const before = currentStoryMap();
    const heldBefore = heldCards;
    let written: MapRows = before;
    undoable({
      label: "Reset the story map",
      apply: () => {
        resetRaw();
        written = currentStoryMap();
        heldCards = [];
        log(STORY_MAPPER_ACTIONS.STORY_MAP_RESET, {});
      },
      revert: () => {
        const { held, ...map } = withResetUndone(currentStoryMap(), before, written, [
          ...heldBefore,
          ...heldCards,
        ]);
        heldCards = held;
        set(map);
      },
    });
  };
  // An Undo toast closes with the page, so nothing can claim a held card after it.
  useEffect(
    () => () => {
      heldCards = [];
    },
    []
  );

  // Reset replaces the whole map, so it asks first, unless the map is still
  // the untouched example or empty, and there is nothing to lose.
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const storyCount = slices.reduce(
    (acc, sl) => acc + steps.reduce((a, st) => a + (sl.cards[st.id]?.length ?? 0), 0),
    0
  );
  const isExampleMap = useMemo(() => {
    const example = defaultStoryMap();
    return (
      JSON.stringify(example.steps) === JSON.stringify(steps) &&
      JSON.stringify(example.slices) === JSON.stringify(slices)
    );
  }, [steps, slices]);
  const isEmptyMap = steps.length === 0 && slices.length === 0;

  // Example cards on the map. Their steps and slices don't count: those can
  // end up holding the user's own cards, and the notice would never go away.
  const hasExampleCards = slices.some((sl) =>
    steps.some((st) => (sl.cards[st.id] ?? []).some((c) => isExampleId(c.id)))
  );
  // Neither is logged: the example isn't the user's own work.
  const clearExample = () => {
    const before = currentStoryMap();
    const after = withoutExample(before);
    undoable({
      label: "Cleared the example",
      apply: () => set(after),
      revert: () => putBack(removedBetween(before, after)),
    });
  };

  const markdown = useMemo(() => toMarkdown({ steps, slices }), [steps, slices]);
  // The share link's copy holds what its Markdown shows.
  const shareState = useMemo(() => toShareState({ steps, slices }), [steps, slices]);
  const verdict = useMemo(() => storyMapVerdict({ steps, slices }), [steps, slices]);

  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // PointerSensor handles mouse + touch + pen. KeyboardSensor adds a11y so
  // keyboard-only users can reorder cards (Tab to focus, Space to pick up,
  // arrows to move, Space to drop).
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Live-region announcements in words. dnd-kit's defaults read the raw
  // "sliceId::stepId::cardId" drag ids aloud.
  const accessibility = useMemo(() => {
    const cardTitle = (cardId: string) => {
      for (const sl of slices) {
        for (const cards of Object.values(sl.cards)) {
          const found = cards.find((c) => c.id === cardId);
          if (found) return found.title;
        }
      }
      return "story card";
    };
    const cellName = (id: UniqueIdentifier) => {
      const { sliceId, stepId } = decodeDragId(String(id));
      const step = steps.find((st) => st.id === stepId)?.name ?? "step";
      const slice = slices.find((sl) => sl.id === sliceId)?.name ?? "slice";
      return `${step}, ${slice}`;
    };
    const cardName = (id: UniqueIdentifier) => `"${cardTitle(decodeDragId(String(id)).cardId)}"`;
    const target = (id: UniqueIdentifier) => {
      const { cardId } = decodeDragId(String(id));
      return cardId === EMPTY_CELL_SENTINEL
        ? `the end of ${cellName(id)}`
        : `${cardName(id)} in ${cellName(id)}`;
    };
    const announcements: Announcements = {
      onDragStart: ({ active }) => `Picked up ${cardName(active.id)} in ${cellName(active.id)}.`,
      onDragOver: ({ active, over }) => {
        if (!over) return `${cardName(active.id)} is no longer over a drop area.`;
        if (over.id === active.id) return `${cardName(active.id)} is back in its original place.`;
        return `${cardName(active.id)} is over ${target(over.id)}.`;
      },
      onDragEnd: ({ active, over }) => {
        if (!over || over.id === active.id) return `${cardName(active.id)} was dropped. Not moved.`;
        return `${cardName(active.id)} was moved to ${cellName(over.id)}.`;
      },
      onDragCancel: ({ active }) =>
        `Moving ${cardName(active.id)} was cancelled. It is back in ${cellName(active.id)}.`,
    };
    return { announcements };
  }, [steps, slices]);

  /* -- Find the card being dragged for the overlay ---- */
  const activeCard = useMemo<StoryCard | null>(() => {
    if (!activeDragId) return null;
    const { sliceId, stepId, cardId } = decodeDragId(activeDragId);
    if (!sliceId || !stepId || !cardId || cardId === EMPTY_CELL_SENTINEL) return null;
    const slice = slices.find((sl) => sl.id === sliceId);
    if (!slice) return null;
    return (slice.cards[stepId] ?? []).find((c) => c.id === cardId) ?? null;
  }, [activeDragId, slices]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const from = decodeDragId(String(active.id));
    const to = decodeDragId(String(over.id));

    const targetSlice = slices.find((sl) => sl.id === to.sliceId);
    if (!targetSlice) return;
    const targetCards = targetSlice.cards[to.stepId] ?? [];

    // When dropping on the cell sentinel (empty step or below the last card),
    // append; otherwise insert at the target card's index.
    let toIndex: number | undefined;
    if (to.cardId === EMPTY_CELL_SENTINEL) {
      toIndex = undefined;
    } else {
      const idx = targetCards.findIndex((c) => c.id === to.cardId);
      toIndex = idx >= 0 ? idx : undefined;
    }

    moveCard(from.sliceId, from.stepId, to.sliceId, to.stepId, from.cardId, toIndex);
    // A card dropped in another cell is mounted anew there, without the focus its
    // grip had. Not after a mouse or a finger: focus would keep the card's icons
    // up, over its title.
    const moved = from.sliceId !== to.sliceId || from.stepId !== to.stepId;
    if (moved && event.activatorEvent instanceof KeyboardEvent) {
      focusSoon(() => byData("card-grip", from.cardId));
    }
  };

  /* -- Export data ---- */
  // Emit an ordered array keyed by step position, NOT an object keyed by
  // step name. The board is keyed by step ID and step names aren't unique
  // (two columns can share a name), so `Object.fromEntries` used
  // to collapse two same-named columns into one key and silently drop an
  // entire column's cards — disagreeing with the clipboard export, which
  // iterates `steps` directly. Nothing imports this JSON back.
  const jsonData = useMemo(
    () => ({
      steps: steps.map((s) => s.name),
      slices: slices.map((sl) => ({
        name: sl.name,
        stories: steps.map((st) => ({
          step: st.name,
          cards: (sl.cards[st.id] ?? []).map((c) => ({
            title: c.title,
            description: c.description,
            ...(c.estimate ? { estimate: c.estimate } : {}),
          })),
        })),
      })),
    }),
    [steps, slices]
  );

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );
  const promptConfig = useMemo(
    () => ({
      toolName: "User Story Map",
      prompts: generateStoryMapperPrompts({ steps, slices }, workspace),
    }),
    [steps, slices, workspace]
  );

  const clipboardText = useMemo(() => toPlainText({ steps, slices }), [steps, slices]);

  /* -- Board geometry ---- */
  // Step columns share ~960 px, 160 to 260 px each. The slice column sticks
  // to the left edge and the step headers to the top, so on a phone one
  // step sits beside its slice labels and the board snaps column by column
  // inside its own scroller; the page never scrolls sideways. The scroll
  // padding is the sticky column's width (plus the board's padding), so a
  // snapped column lands just right of it instead of under it. In a narrow
  // board a step takes the room beside the labels and no more: a card, or
  // the form that edits it, is never half under them.
  const [boardRef, boardWidth] = useBoxWidth<HTMLDivElement>();
  const narrow = boardWidth > 0 && boardWidth < 480;
  const colWidth = Math.max(
    160,
    Math.min(
      260,
      Math.floor(960 / Math.max(steps.length, 1)),
      narrow ? boardWidth - NARROW_BESIDE : Infinity
    )
  );
  const sliceColumn = narrow ? "w-[120px]" : "w-[172px]";
  const paper = paperFit(steps.length, colWidth);

  return (
    <ToolPageWrapper
      toolId="story-mapper"
      title="User Story Mapper"
      description="Map user journeys horizontally as steps, slice vertically by release priority, and fill cells with story cards."
      category="Sprint Planning & Estimation"
      nextStep={{ preview: hasExampleCards }}
    >
      {hasExampleCards && <ExampleNotice onClear={clearExample} />}
      <DndContext
        sensors={sensors}
        accessibility={accessibility}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="space-y-4">
          {/* ---- Toolbar ---- */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2 text-sub text-sm">
              <MapIcon className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>
                {plural(steps.length, "step")} · {plural(slices.length, "slice")} ·{" "}
                {plural(storyCount, "story", "stories")}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AiPromptGenerator config={promptConfig} />
              <ExportButton
                filename="story-map"
                clipboardText={clipboardText}
                jsonData={jsonData}
                markdown={markdown}
                shareState={shareState}
              />
              <Button
                variant="danger-ghost"
                size="sm"
                onClick={() => (isExampleMap || isEmptyMap ? reset() : setConfirmResetOpen(true))}
              >
                Reset
              </Button>
            </div>
          </div>

          {storyCount === 0 ? (
            <EmptyState
              picture={AMR_BOARD}
              icon={MapIcon}
              padding="md"
              action={<LoadExampleButton onLoad={loadExampleMap} />}
            >
              No stories yet. Add the steps of the user&apos;s journey along the top, release slices
              down the side, then type stories into the cells.
            </EmptyState>
          ) : (
            <p className="text-sm font-medium text-text">{verdict}</p>
          )}

          {/* ---- Board ---- */}
          <div
            ref={boardRef}
            role="region"
            aria-label="Story map"
            // scroll-pt keeps a focused card clear of the sticky step headers
            // (WCAG 2.4.11), as scroll-pl does for the sticky slice column;
            // the headers grow with 44 px touch targets on a coarse pointer.
            className={cn(
              "relative w-full overflow-auto overscroll-x-contain rounded-xl border border-border bg-surface snap-x snap-proximity scroll-pt-12 [@media(pointer:coarse)]:scroll-pt-20",
              // A phone shows whole slices and scrolls the page: a box that scrolls
              // inside it ended in the middle of one.
              "sm:max-h-[75vh]",
              narrow ? "scroll-pl-[132px]" : "scroll-pl-[184px]"
            )}
          >
            <div
              className="w-max min-w-full p-3 print:[zoom:var(--paper-zoom)]"
              style={
                {
                  "--paper-column": `${paper.column}px`,
                  "--paper-zoom": paper.zoom,
                } as CSSProperties
              }
            >
              {/* Header row: steps, stuck to the top of the board */}
              <div className="sticky top-0 z-20 flex items-stretch bg-surface">
                {/* Over the slice labels, stuck in the corner: where the road starts */}
                <div className={cn("sticky left-0 z-30 shrink-0 bg-surface", sliceColumn)}>
                  {/* A box of its own to stand in: on paper nothing is sticky. */}
                  <div className="relative h-full">
                    <RoadStart />
                  </div>
                </div>

                {/* Step headers: signs along the road */}
                {steps.map((step, stepIdx) => (
                  <div
                    key={step.id}
                    data-step-header={step.id}
                    className="group flex flex-col flex-shrink-0 mr-3 last:mr-0 snap-start print:!w-[var(--paper-column)]"
                    style={{ width: colWidth }}
                  >
                    <div className="ink-box relative isolate flex flex-1 items-center gap-1.5 px-2 py-[3px]">
                      <span className="ink-tint absolute inset-0 -z-10 rounded-[inherit] bg-[var(--tool-pigment,var(--pigment-accent))]" />
                      <InkCircle
                        decorative
                        seed={stepIdx}
                        paint="tool"
                        className="h-6 w-6 font-data text-xs"
                      >
                        {stepIdx + 1}
                      </InkCircle>
                      <EditableName
                        value={step.name}
                        onChange={(name) => renameStep(step.id, name)}
                        className="flex-1 text-sm font-semibold text-text truncate print:whitespace-normal"
                        // As tall as the name it takes the place of, or the road would drop.
                        inputClassName="px-1.5 pointer-fine:md:h-6"
                      />
                      {steps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeStep(step.id)}
                          className="print:hidden btn-danger-ghost min-touch-coarse flex-shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100 p-0.5 rounded inline-flex items-center justify-center"
                          title="Remove step"
                          aria-label={`Remove step ${step.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <Road width={colWidth} seed={stepIdx + 2} last={stepIdx === steps.length - 1} />
                  </div>
                ))}

                {/* Add step */}
                <div className="ml-3 flex shrink-0 items-start print:hidden">
                  <InlineAdd
                    className="w-48"
                    triggerClassName="h-8 text-accent"
                    triggerLabel="Add step"
                    fieldLabel="New step name"
                    placeholder="Step name, then Enter"
                    requiredMessage="Type a step name first."
                    max={80}
                    onAdd={addStep}
                  />
                </div>
              </div>

              {/* Slice rows */}
              {slices.map((slice, sliceIdx) => (
                <div key={slice.id} className="relative flex items-stretch pt-3">
                  <ReleaseLine />
                  {/* Slice label, stuck to the left of the board */}
                  <div
                    data-slice-header={slice.id}
                    className={cn(
                      "group sticky left-0 z-10 flex shrink-0 flex-col bg-surface pr-3",
                      sliceColumn
                    )}
                  >
                    {/* The column hides the cells that scroll under it, and the line with them. */}
                    <ReleaseLine />
                    <div className="relative flex h-full flex-col gap-1.5 pb-5 pl-2.5">
                      {/* The delete button sits beside the flag, so the name has the
                          column's whole width: beside it, "Foundation" broke in two on
                          a phone. */}
                      <div>
                        <SliceFlag>Slice {sliceIdx + 1}</SliceFlag>
                        <EditableName
                          value={slice.name}
                          onChange={(name) => renameSlice(slice.id, name)}
                          className="mt-1 block w-full whitespace-normal text-sm font-medium text-text [overflow-wrap:anywhere]"
                        />
                        {slices.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSlice(slice.id)}
                            className="print:hidden btn-danger-ghost min-touch-coarse absolute right-0 top-0.5 [@media(pointer:coarse)]:-top-2.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100 p-0.5 rounded inline-flex items-center justify-center"
                            title="Remove slice"
                            aria-label={`Remove slice ${slice.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <SliceFooter slice={slice} steps={steps} log={log} />
                    </div>
                  </div>

                  {/* Cells */}
                  {steps.map((step) => (
                    <div
                      key={step.id}
                      className="mb-5 flex-shrink-0 mr-3 last:mr-0 snap-start rounded-lg bg-surface-deep p-2 print:!w-[var(--paper-column)] print:p-0"
                      style={{ width: colWidth }}
                    >
                      <CellDropZone
                        sliceId={slice.id}
                        stepId={step.id}
                        cellName={`${step.name}, ${slice.name}`}
                        cards={slice.cards[step.id] ?? []}
                        onMove={moveCard}
                        onAdd={(title) => addCard(slice.id, step.id, title)}
                        log={log}
                      />
                    </div>
                  ))}
                </div>
              ))}

              {/* Add slice */}
              <div className={cn("sticky left-0 mt-3", sliceColumn)}>
                <InlineAdd
                  triggerClassName="h-8 text-accent"
                  triggerLabel="Add slice"
                  fieldLabel="New slice name"
                  placeholder="Slice name, then Enter"
                  requiredMessage="Type a slice name first."
                  max={80}
                  onAdd={addSlice}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Drag overlay */}
        <DragOverlay>{activeCard ? <StaticCard card={activeCard} /> : null}</DragOverlay>
      </DndContext>

      <ConfirmDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title="Reset the story map?"
        description={`Its ${storyCount} ${storyCount === 1 ? "story" : "stories"}, ${steps.length} step${steps.length === 1 ? "" : "s"} and ${slices.length} slice${slices.length === 1 ? "" : "s"} are replaced with the example map.`}
        confirmLabel="Reset map"
        onConfirm={reset}
      />
    </ToolPageWrapper>
  );
}

/**
 * Under a slice's name: its point total and what's unsized, then where the
 * slice goes next. "Send to backlog" makes a story per card (with points);
 * "Plan this release" opens Release Planner on this slice, which sums its
 * numeric estimates (it reads `?slice=`, so slice ids stay stable). An
 * example slice can be planned too: the plan is a read-only forecast that
 * Release Planner marks "(example)", and nothing reaches the backlog or a
 * sprint, unlike a send.
 */
function SliceFooter({ slice, steps, log }: { slice: Slice; steps: Step[]; log: LogFn }) {
  const totals = sliceTotals(slice, steps);
  const toSend = cardsToSend(slice, steps).length;
  const sent = sliceCards(slice, steps).filter(inBacklog).length;
  const link =
    "min-touch-coarse inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-sub underline-offset-2 hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <div className="mt-auto space-y-0.5">
      {/* A card per story, painted once it is sized. */}
      {totals.cards > 16 ? (
        <Meter value={totals.estimated} max={totals.cards} small className="mb-1.5 mr-1" />
      ) : (
        totals.cards > 0 && (
          <Tally
            shape="card"
            count={totals.estimated}
            of={totals.cards}
            itemClassName="h-4 w-3.5"
          />
        )
      )}
      <p className="px-0.5 font-data text-xs text-sub">
        <span className="sr-only">Slice total: </span>
        {sliceSummary(totals)}
      </p>
      {toSend > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            const count = sendSliceToBacklog(slice.id);
            if (count > 0) {
              log(STORY_MAPPER_ACTIONS.CARDS_SENT, {
                route: "backlog-story",
                count,
                sliceId: slice.id,
              });
            }
            // The button gives way to "All in backlog": focus that, not <body>.
            focusSoon(() => byData("slice-sent", slice.id));
          }}
          // Wraps in the 140 px slice column at 375 px rather than running
          // past its border (the base Button is nowrap).
          className="print:hidden h-auto md-fine:h-auto w-full justify-start gap-1 whitespace-normal px-1.5 py-1 text-left text-xs text-sub hover:bg-accent/10 hover:text-accent"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            Send {toSend} to backlog <span className="sr-only">from {slice.name}</span>
          </span>
        </Button>
      )}
      {toSend === 0 && sent > 0 && (
        <Link
          href="/sprint-planning"
          data-slice-sent={slice.id}
          className={cn(link, "text-success")}
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          All in backlog
          <span className="sr-only">: {slice.name}</span>
        </Link>
      )}
      {totals.cards > 0 && (
        <Link
          href={`/release-planner?slice=${encodeURIComponent(slice.id)}`}
          className={cn(link, "print:hidden")}
        >
          <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
          Plan this release
          <span className="sr-only">: {slice.name}</span>
        </Link>
      )}
    </div>
  );
}
