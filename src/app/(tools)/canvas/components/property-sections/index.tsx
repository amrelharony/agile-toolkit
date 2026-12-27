"use client";

/**
 * The style controls for a selection, split by what they edit so a
 * second surface (the phone's Style sheet) lays out the same sections
 * the floating property bar shows.
 *
 * PROPERTY_SECTIONS is the registry: each section says when it shows
 * (`when`), which group it sits in on the bar (a separator goes between
 * groups that render, never at an end, so a section never draws its
 * own), its heading in the sheet, whether a viewer or a commenter gets
 * it (`readOnlySafe`: it changes nothing), and, for a sticky's compact
 * bar, its rows in the ⋯ menu instead of a control on the bar (`menu`).
 *
 * What's editable per type:
 *   sticky    → color (pastels), textColor ("A"), fontSize (Auto/S–XL), fontFamily
 *   shape     → which shape, fill, stroke (None too), strokeWidth, dashed,
 *               opacity, contentColor ("A")
 *   image     → opacity
 *   text      → a heading or body look, color, fontSize (S–XL), fontWeight,
 *               align, fontFamily, a width that fits its text
 *   line/arrow→ stroke, strokeWidth, dashed
 *   connector → stroke, strokeWidth, dashed, routing, arrowStart, arrowEnd
 *   freehand  → stroke, strokeWidth
 *   frame     → fill (label edited via inline-edit)
 *   card      → accent, details
 *   timer / kanban → presets
 *   voting    → Reveal / New round, scale (presets or a comma list)
 *   table     → row, column and cell colour, at the cell last pressed
 *   mind map  → a topic's colour (its branch's too), and the way the map grows
 *   embed     → (no style)
 * Tags are common to everything but embeds.
 *
 * Locked objects keep their style: the controls show and change the rest
 * ("2 locked skipped"), and a selection that's all locked gets "Locked ·
 * Unlock" in their place ("Locked · Live board" for a live board's cards,
 * which their board locks). Locking stops moving and editing, not use: a
 * timer's clock (its length, −1m and +1m) and a vote's Reveal and New
 * round show for a locked one too (`usableWhenLocked`, lib/widget-use).
 */

import { Fragment, type ReactNode } from "react";
import { Lock, LockOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { shortcutLabel } from "@/lib/whiteboard/keyboard";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { CanvasObjectActions } from "../../hooks/use-canvas-shortcuts";
import {
  NO_SELECTION_ACTIONS,
  selectionMenuOptions,
  useSelectionActions,
} from "../../hooks/use-selection-actions";
import { Section } from "../section";
import { groupSelection, type PatchStyles, type SelectionGroups } from "./shared";
import {
  BarLayoutProvider,
  ToolbarSeparator,
  boardOf,
  controlBox,
  useBarLayout,
  type BarLayout,
} from "./primitives";
import {
  BarOverflowMenu,
  selectionMenuGroups,
  type BarMenuApi,
  type BarMenuGroup,
  type BarMenuPopover,
  type BarMenuPopoverSlot,
} from "./bar-menu";
import {
  ArrowheadSection,
  ConnectorSection,
  DashedToggle,
  FrameFillSection,
  FrameSizeSection,
  OpacitySection,
  ShapeFillSection,
  ShapeInkSection,
  ShapeKindSection,
  StrokeColorSection,
  StrokeWidthSection,
} from "./paint-sections";
import { StickyColorSection, StickyInkSection } from "./sticky-sections";
import {
  FontFamilySection,
  FontMenuRows,
  SizeSection,
  TextColorSection,
  TextPresetSection,
  TextStyleSection,
} from "./text-sections";
import {
  CardAccentSection,
  CardAssigneeSection,
  CardColumnSection,
  CardDueSection,
  CardPointsSection,
  sharedColumns,
  type CardEdit,
} from "./card-sections";
import {
  CardDetailsSection,
  EmbedNote,
  KanbanSection,
  TimerSection,
  VoteRoundSection,
  VotingSection,
} from "./widget-sections";
import { MapLayoutSection, TopicColorSection } from "./mind-map-sections";
import { TableCellColorSection, TableColumnSection, TableRowSection } from "./table-sections";
import { TagsEditor, TagsMenuRow, TagsPopover } from "./tags-editor";

export type { CardEdit } from "./card-sections";
export { groupSelection, type PatchStyles, type SelectionGroups } from "./shared";
export {
  BarOverflowMenu,
  SelectionMenuButton,
  type BarMenuApi,
  type BarMenuGroup,
  type BarMenuPopover,
} from "./bar-menu";
export {
  BarLayoutProvider,
  BarPopover,
  ChipButton,
  Segmented,
  ToggleButton,
  ToolbarSeparator,
  type BarLayout,
} from "./primitives";

/** Who is looking: an editor, or a viewer or commenter (nothing on the bar may change the board). */
export type PropertyBarMode = "edit" | "readOnly";

export interface SectionContext {
  layout: BarLayout;
  mode: PropertyBarMode;
  /** A sticky's compact bar: Font and Tags are rows of its ⋯ menu. */
  compact: boolean;
  /** Opens a card's details; a card's Details shows only with it. */
  onOpenCardDetail?: (cardId: string) => void;
  /** A plain kanban column's "+ Add card": Edit columns has one per column. */
  onAddKanbanCard?: (kanbanId: string, col: number) => void;
  /** Cards' quick fields: their chips show only with it. */
  cardEdit?: CardEdit;
}

export interface SectionRenderProps {
  /** The objects the controls change (the unlocked ones). */
  sel: SelectionGroups;
  onPatch: PatchStyles;
  ctx: SectionContext;
}

export interface PropertySectionDef {
  id: string;
  /** Sections of one group sit together on the bar; a separator goes between groups. */
  group: string;
  /** Its heading in the phone's Style sheet. */
  title: (sel: SelectionGroups) => string;
  /** Whether the selection has anything it edits (it must then render something). */
  when: (sel: SelectionGroups, ctx: SectionContext) => boolean;
  /** Shown to a viewer or a commenter too: it changes nothing on the board. */
  readOnlySafe?: boolean;
  /**
   * Using its objects, not editing them (a timer's clock): an editor gets
   * it for the locked ones too, and the board lets a locked one take only
   * those fields (onPatchStyles, lib/widget-use).
   */
  usableWhenLocked?: boolean;
  render: (p: SectionRenderProps) => ReactNode;
  /** On a compact bar, its rows in the ⋯ menu in place of a control on the bar. */
  menu?: (p: SectionRenderProps & { api: BarMenuApi }) => ReactNode;
  /** A popover one of its menu rows opens (BarMenuApi.openPopover with this id). */
  popover?: (p: SectionRenderProps & BarMenuPopoverSlot) => ReactNode;
}

const stroked = (s: SelectionGroups) =>
  s.shapes.length + s.lines.length + s.connectors.length + s.freehands.length > 0;
const hasText = (s: SelectionGroups) => s.stickies.length + s.texts.length > 0;
const only = (s: SelectionGroups, type: WhiteboardObject["type"]) =>
  s.types.size === 1 && s.types.has(type);

const oneTable = (s: SelectionGroups) => s.tables.length === 1 && s.all.length === 1;

/** Every section, in the bar's order. */
export const PROPERTY_SECTIONS: readonly PropertySectionDef[] = [
  {
    id: "stickyColor",
    group: "stickyColor",
    title: (s) => (s.types.size === 1 ? "Colour" : "Sticky colour"),
    when: (s) => s.stickies.length > 0,
    render: (p) => <StickyColorSection {...p} />,
  },
  {
    id: "shapeKind",
    group: "shapeKind",
    title: () => "Shape",
    when: (s) => s.shapes.length > 0,
    render: (p) => <ShapeKindSection {...p} />,
  },
  {
    id: "fill",
    group: "fill",
    title: () => "Fill",
    when: (s) => s.shapes.length > 0,
    render: (p) => <ShapeFillSection {...p} />,
  },
  {
    id: "stroke",
    group: "stroke",
    title: () => "Stroke",
    when: stroked,
    render: (p) => <StrokeColorSection {...p} />,
  },
  {
    id: "strokeWidth",
    group: "strokeStyle",
    title: () => "Stroke width",
    when: stroked,
    render: (p) => <StrokeWidthSection {...p} />,
  },
  {
    id: "dashed",
    group: "strokeStyle",
    title: () => "Line style",
    when: (s) => s.lines.length + s.connectors.length + s.shapes.length > 0,
    render: (p) => <DashedToggle {...p} />,
  },
  {
    id: "opacity",
    group: "strokeStyle",
    title: () => "Opacity",
    when: (s) => s.shapes.length + s.images.length > 0,
    render: (p) => <OpacitySection {...p} />,
  },
  {
    id: "connector",
    group: "connector",
    title: () => "Connector",
    when: (s) => s.connectors.length > 0,
    render: (p) => <ConnectorSection {...p} />,
  },
  {
    id: "arrowheads",
    group: "connector",
    title: () => "Arrowheads",
    when: (s) => s.lines.length + s.connectors.length > 0,
    render: (p) => <ArrowheadSection {...p} />,
  },
  {
    id: "textPreset",
    group: "textPreset",
    title: () => "Heading or body",
    when: (s) => only(s, "text"),
    render: (p) => <TextPresetSection {...p} />,
  },
  {
    id: "textColor",
    group: "textColor",
    title: (s) => (s.stickies.length > 0 ? "Text box colour" : "Colour"),
    when: (s) => s.texts.length > 0,
    render: (p) => <TextColorSection {...p} />,
  },
  {
    id: "size",
    group: "size",
    title: () => "Size",
    when: hasText,
    render: (p) => <SizeSection {...p} />,
  },
  {
    id: "ink",
    group: "ink",
    title: () => "Text colour",
    when: (s) => s.stickies.length > 0,
    render: (p) => <StickyInkSection {...p} />,
  },
  {
    // A shape's "A", beside a sticky's in a mixed selection.
    id: "shapeInk",
    group: "ink",
    title: (s) => (s.stickies.length > 0 ? "Shape text colour" : "Text colour"),
    when: (s) => s.shapes.length > 0,
    render: (p) => <ShapeInkSection {...p} />,
  },
  {
    id: "font",
    group: "font",
    title: () => "Font",
    when: hasText,
    render: (p) => <FontFamilySection {...p} />,
    menu: (p) => <FontMenuRows {...p} />,
  },
  {
    id: "textStyle",
    group: "textStyle",
    title: () => "Style",
    when: (s) => s.texts.length > 0,
    render: (p) => <TextStyleSection {...p} />,
  },
  {
    id: "frameSize",
    group: "frameSize",
    title: () => "Shape",
    when: (s) => s.frames.length > 0 && only(s, "frame"),
    render: (p) => <FrameSizeSection {...p} />,
  },
  {
    id: "frameFill",
    group: "frameFill",
    title: () => "Background",
    when: (s) => s.frames.length > 0 && only(s, "frame"),
    render: (p) => <FrameFillSection {...p} />,
  },
  {
    id: "cardAccent",
    group: "cardAccent",
    title: () => "Accent",
    when: (s) => s.cards.length > 0,
    render: (p) => <CardAccentSection {...p} />,
  },
  {
    id: "cardColumn",
    group: "cardFields",
    title: () => "Column",
    when: (s, ctx) =>
      s.cards.length > 0 && !!ctx.cardEdit && sharedColumns(s.cards, ctx.cardEdit) !== null,
    render: (p) => <CardColumnSection sel={p.sel} edit={p.ctx.cardEdit!} />,
  },
  {
    id: "cardAssignee",
    group: "cardFields",
    title: () => "Assignee",
    when: (s, ctx) => s.cards.length > 0 && !!ctx.cardEdit,
    render: (p) => <CardAssigneeSection sel={p.sel} edit={p.ctx.cardEdit!} />,
  },
  {
    id: "cardDue",
    group: "cardFields",
    title: () => "Due date",
    when: (s, ctx) => s.cards.length > 0 && !!ctx.cardEdit,
    render: (p) => <CardDueSection sel={p.sel} edit={p.ctx.cardEdit!} />,
  },
  {
    id: "cardPoints",
    group: "cardFields",
    title: () => "Points",
    when: (s, ctx) => s.cards.length > 0 && !!ctx.cardEdit,
    render: (p) => <CardPointsSection sel={p.sel} edit={p.ctx.cardEdit!} />,
  },
  {
    id: "cardDetails",
    group: "cardDetails",
    title: () => "Card",
    when: (s, ctx) => s.cards.length === 1 && !!ctx.onOpenCardDetail,
    readOnlySafe: true,
    render: (p) => <CardDetailsSection sel={p.sel} onOpenCardDetail={p.ctx.onOpenCardDetail!} />,
  },
  {
    id: "timer",
    group: "timer",
    title: () => "Timer",
    when: (s) => s.timers.length > 0,
    usableWhenLocked: true,
    render: (p) => <TimerSection {...p} />,
  },
  {
    // Reveal, then New round: using the vote, so a locked one gets it.
    id: "voteRound",
    group: "voteRound",
    title: () => "Round",
    when: (s) => s.votings.length > 0,
    usableWhenLocked: true,
    render: (p) => <VoteRoundSection {...p} />,
  },
  {
    id: "voting",
    group: "voting",
    title: () => "Scale",
    when: (s) => s.votings.length > 0,
    render: (p) => <VotingSection {...p} />,
  },
  {
    id: "kanban",
    group: "kanban",
    title: () => "Columns",
    when: (s) => s.kanbans.length > 0,
    render: (p) => <KanbanSection {...p} onAddCard={p.ctx.onAddKanbanCard} />,
  },
  {
    // One table's: each works on the cell last pressed in it.
    id: "tableRow",
    group: "table",
    title: () => "Rows",
    when: oneTable,
    render: (p) => <TableRowSection {...p} />,
  },
  {
    id: "tableColumn",
    group: "table",
    title: () => "Columns",
    when: oneTable,
    render: (p) => <TableColumnSection {...p} />,
  },
  {
    id: "tableColor",
    group: "table",
    title: () => "Cell colour",
    when: oneTable,
    render: (p) => <TableCellColorSection {...p} />,
  },
  {
    id: "topicColor",
    group: "topicColor",
    title: () => "Topic colour",
    when: (s) => only(s, "mindMapNode"),
    render: (p) => <TopicColorSection {...p} />,
  },
  {
    id: "mapLayout",
    group: "mapLayout",
    title: () => "Map layout",
    when: (s) => only(s, "mindMapNode") && new Set(s.topics.map((t) => t.mindMapId)).size === 1,
    render: (p) => <MapLayoutSection {...p} />,
  },
  {
    id: "embed",
    group: "embed",
    title: () => "Embed",
    when: (s) => only(s, "embed"),
    render: () => <EmbedNote />,
  },
  {
    // Tags (Phase 26) — common to all object types. Tags are read across
    // the union of selected objects' tags, and each add/remove fans out
    // across all of them. The same tag namespace is shared with
    // Story.tags / Risk.tags so a sticky tagged "blocker" surfaces in the
    // same filter.
    id: "tags",
    group: "tags",
    title: () => "Tags",
    when: (s) => s.all.length > 0 && !s.types.has("embed"),
    render: (p) => <TagsEditor selection={p.sel.all} onPatch={p.onPatch} />,
    menu: (p) => <TagsMenuRow selection={p.sel.all} onOpen={() => p.api.openPopover("tags")} />,
    popover: (p) => (
      <TagsPopover
        selection={p.sel.all}
        onPatch={p.onPatch}
        open={p.open}
        onOpenChange={p.onOpenChange}
        anchorRef={p.anchorRef}
      />
    ),
  },
];

/**
 * Most tab stops an editor's bar may have, by the one kind of object
 * selected, counted as on a touch screen (Duplicate and Delete there),
 * with a sticky's random pick and a connector's Reconnect. A ratchet: the
 * test holds each bar to it, so a new control takes another's place or
 * goes in a menu, and a number only goes down. A sticky's is the compact
 * bar: colour, size, custom size, text colour, the pick and ⋯. The stroke
 * is one ring chip for every stroked kind, its width one radiogroup; the
 * rest are what they are today: one per swatch (the next rounds fold those
 * into chips).
 */
export const BAR_BUDGET = {
  sticky: 6,
  shape: 10,
  text: 10,
  line: 8,
  connector: 11,
  freehand: 5,
  frame: 13,
  card: 9,
  timer: 8,
  voting: 6,
  kanban: 6,
  table: 9,
  embed: 2,
  image: 3,
} as const;

export interface SectionPlanOptions {
  layout?: BarLayout;
  mode?: PropertyBarMode;
  /** The selected objects that are locked; read from the objects when left out. */
  lockedIds?: ReadonlySet<string>;
  /**
   * The selected objects a live board lays out (a story map's cards, a
   * closed sprint's): their board sets their lock, and toggleLock leaves
   * them to it, so the bar offers no Unlock for them.
   */
  liveIds?: ReadonlySet<string>;
  onOpenCardDetail?: (cardId: string) => void;
  onAddKanbanCard?: (kanbanId: string, col: number) => void;
  cardEdit?: CardEdit;
}

export interface SectionPlan {
  /** The objects the controls show and change: the unlocked ones, for an editor. */
  sel: SelectionGroups;
  /** What a section `usableWhenLocked` shows and changes: every selected object. */
  usableSel: SelectionGroups;
  ctx: SectionContext;
  /** How many of the selected objects are locked. */
  lockedCount: number;
  /** How many of those a live board locks (only the board unlocks them). */
  liveLockedCount: number;
  /** Every selected object is locked. */
  allLocked: boolean;
  /** The sections on the bar (or in the sheet), in order. */
  bar: PropertySectionDef[];
  /** A compact bar's sections in its ⋯ menu. */
  menu: PropertySectionDef[];
}

/** Which sections a selection gets, where, and for which of its objects. */
export function planSections(
  selection: readonly WhiteboardObject[],
  {
    layout = "bar",
    mode = "edit",
    lockedIds,
    liveIds,
    onOpenCardDetail,
    onAddKanbanCard,
    cardEdit,
  }: SectionPlanOptions = {}
): SectionPlan {
  const isLocked = (o: WhiteboardObject) => (lockedIds ? lockedIds.has(o.id) : !!o.locked);
  const locked = selection.filter(isLocked);
  const lockedCount = locked.length;
  const liveLockedCount = liveIds ? locked.filter((o) => liveIds.has(o.id)).length : 0;
  const allLocked = selection.length > 0 && lockedCount === selection.length;
  const editable = mode === "edit" && !allLocked;
  // A locked object keeps its style (the board skips it), so the controls
  // show what they'd change: the rest.
  const sel = groupSelection(
    editable && lockedCount > 0 ? selection.filter((o) => !isLocked(o)) : selection
  );
  const usableSel = mode === "edit" && lockedCount > 0 ? groupSelection(selection) : sel;
  const compact = layout === "bar" && editable && (sel.stickies.length > 0 || only(sel, "image"));
  const ctx: SectionContext = {
    layout,
    mode,
    compact,
    onOpenCardDetail,
    onAddKanbanCard,
    cardEdit,
  };
  const shown = PROPERTY_SECTIONS.filter((d) =>
    d.usableWhenLocked && mode === "edit"
      ? d.when(usableSel, ctx)
      : (editable || d.readOnlySafe) && d.when(sel, ctx)
  );
  return {
    sel,
    usableSel,
    ctx,
    lockedCount,
    liveLockedCount,
    allLocked,
    bar: compact ? shown.filter((d) => !d.menu) : shown,
    menu: compact ? shown.filter((d) => d.menu) : [],
  };
}

/** Whether the plan puts anything on the bar (the lock notice, a section, ⋯). */
export function planHasContent(plan: SectionPlan): boolean {
  return plan.bar.length > 0 || plan.ctx.compact || hasLockNotice(plan);
}

function hasLockNotice(plan: SectionPlan): boolean {
  return plan.ctx.mode === "edit" && plan.lockedCount > 0;
}

/** A group of the bar: a separator goes between two. */
export interface BarGroup {
  id: string;
  node: ReactNode;
}

/** The groups with one separator between neighbours, none at an end. */
export function joinBarGroups(groups: readonly BarGroup[]): ReactNode {
  return groups.map((g, i) => (
    <Fragment key={g.id}>
      {i > 0 && <ToolbarSeparator />}
      {g.node}
    </Fragment>
  ));
}

/** What a live board's lock is, for a tooltip. */
const LIVE_LOCK_TITLE = "A live board lays out its own cards and sets their lock";

/**
 * "Locked · Unlock" for a selection that's all locked (Unlock is the
 * board's toggleLock, as Cmd+L), or how many locked objects the controls
 * leave as they are. A live board's card (`live` of the `count`) is the
 * board's to unlock, not the user's: no Unlock for a selection of only
 * those ("Locked · Live board"), and no advice to unlock them.
 */
function LockNotice({
  allLocked,
  count,
  live,
  onUnlock,
}: {
  allLocked: boolean;
  count: number;
  live: number;
  onUnlock?: () => void;
}) {
  const layout = useBarLayout();
  const label = cn(
    "flex shrink-0 items-center gap-1 whitespace-nowrap px-1 text-sub",
    layout === "sheet" ? "text-sm" : "text-xs"
  );
  if (!allLocked) {
    return (
      <span
        className={label}
        title={
          live > 0
            ? `Locked objects keep their style. ${LIVE_LOCK_TITLE}.`
            : "Locked objects keep their style. Unlock them to change it."
        }
      >
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        {count} locked skipped
      </span>
    );
  }
  const onlyLive = live === count;
  return (
    <div role="group" aria-label="Locked" className="flex shrink-0 items-center gap-0.5">
      <span className={label}>
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        Locked
      </span>
      {onlyLive && (
        <span className={label} title={LIVE_LOCK_TITLE}>
          · Live board
        </span>
      )}
      {onUnlock && !onlyLive && (
        <button
          type="button"
          onClick={(e) => {
            const button = e.currentTarget;
            const board = boardOf(button);
            onUnlock();
            // Unlocked, the notice gives way to the controls and focus
            // would drop to <body>: the board takes it instead.
            setTimeout(() => {
              const lost = !document.activeElement || document.activeElement === document.body;
              if (!button.isConnected && lost) board?.focus({ preventScroll: true });
            }, 0);
          }}
          title={`Unlock (${shortcutLabel("Mod+l")})`}
          className={cn(
            controlBox(layout),
            "flex shrink-0 items-center justify-center gap-1 rounded text-accent transition-colors hover:bg-accent/10"
          )}
        >
          <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
          Unlock
        </button>
      )}
    </div>
  );
}

/**
 * Every section the selection gets, laid out for the bar (groups with a
 * separator between) or the sheet (titled rows, wrapping 44 px controls).
 * On a sticky's compact bar, Font and Tags go into the ⋯ menu, with the
 * selection's actions (`actions`); `extraGroups` (the bar's own: Reconnect,
 * the random pick) go before it. `leadGroups` (Align) start the bar, so a
 * mixed selection's long bar never scrolls them out of view.
 */
export function PropertySections({
  selection,
  onPatch,
  onOpenCardDetail,
  onAddKanbanCard,
  cardEdit,
  layout = "bar",
  mode = "edit",
  lockedIds,
  liveIds,
  actions,
  leadGroups = [],
  extraGroups = [],
}: {
  selection: readonly WhiteboardObject[];
  onPatch: PatchStyles;
  onOpenCardDetail?: (cardId: string) => void;
  onAddKanbanCard?: (kanbanId: string, col: number) => void;
  cardEdit?: CardEdit;
  layout?: BarLayout;
  mode?: PropertyBarMode;
  lockedIds?: ReadonlySet<string>;
  /** The selected objects a live board lays out (SectionPlanOptions.liveIds). */
  liveIds?: ReadonlySet<string>;
  /** The board's handlers: the ⋯ menu's actions and Unlock. Left out in read-only views. */
  actions?: CanvasObjectActions;
  leadGroups?: readonly BarGroup[];
  extraGroups?: readonly BarGroup[];
}) {
  const plan = planSections(selection, {
    layout,
    mode,
    lockedIds,
    liveIds,
    onOpenCardDetail,
    onAddKanbanCard,
    cardEdit,
  });
  const menuActions = useSelectionActions(actions ?? NO_SELECTION_ACTIONS, {
    allLocked: plan.allLocked,
    ...selectionMenuOptions(selection),
  });
  const props: SectionRenderProps = { sel: plan.sel, onPatch, ctx: plan.ctx };
  const usableProps: SectionRenderProps = { ...props, sel: plan.usableSel };
  const propsFor = (d: PropertySectionDef) => (d.usableWhenLocked ? usableProps : props);
  const notice = hasLockNotice(plan) && (
    <LockNotice
      allLocked={plan.allLocked}
      count={plan.lockedCount}
      live={plan.liveLockedCount}
      onUnlock={actions?.toggleLock}
    />
  );

  if (layout === "sheet") {
    return (
      <BarLayoutProvider value="sheet">
        {notice && <div className="px-1 pt-3">{notice}</div>}
        {plan.bar.map((d) => (
          <Section
            key={d.id}
            title={d.title(plan.sel)}
            bodyClassName="flex flex-wrap items-center gap-1"
          >
            {d.render(propsFor(d))}
          </Section>
        ))}
      </BarLayoutProvider>
    );
  }

  const groups: BarGroup[] = [...leadGroups];
  if (notice) groups.push({ id: "locked", node: notice });
  for (const d of plan.bar) {
    const last = groups[groups.length - 1];
    if (last?.id === d.group) {
      last.node = (
        <>
          {last.node}
          {d.render(propsFor(d))}
        </>
      );
    } else {
      groups.push({ id: d.group, node: d.render(propsFor(d)) });
    }
  }
  groups.push(...extraGroups);
  if (plan.ctx.compact) {
    const menuGroups: BarMenuGroup[] = plan.menu.map((d) => ({
      id: d.id,
      render: (api) => d.menu!({ ...props, api }),
    }));
    if (actions) menuGroups.push(...selectionMenuGroups(selection, menuActions));
    const popovers: BarMenuPopover[] = plan.menu
      .filter((d) => d.popover)
      .map((d) => ({ id: d.id, render: (slot) => d.popover!({ ...props, ...slot }) }));
    groups.push({
      id: "more",
      node: <BarOverflowMenu groups={menuGroups} popovers={popovers} />,
    });
  }
  return <BarLayoutProvider value="bar">{joinBarGroups(groups)}</BarLayoutProvider>;
}
