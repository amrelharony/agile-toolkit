"use client";

/**
 * The board as a list: its sections in order, a kanban's columns, then
 * what is in none of them, with the words of everything on it. A wide
 * board is hard to read and harder to sort on a phone, and a screen reader
 * has no picture of it at all: here it's read top to bottom, searched, and
 * sorted with one thumb.
 *
 * - A row's words go to it on the board.
 * - The box beside it ticks it, and ticks are the board's own selection:
 *   the bar along the bottom moves, sorts, edits or deletes what's ticked.
 *   While anything is ticked by its box, a press on a row ticks it too,
 *   and a section's + is All, for the lot.
 * - A section's + points the field along the bottom at it; Enter adds a
 *   note there, and the field stays for the next. Several lines are a note
 *   each.
 *
 * The sections are where things stand on the board (lib/board-list), and
 * where a note lands in one is lib/list-moves. A viewer reads, searches and
 * goes to things.
 */

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowRight,
  Check,
  FolderPlus,
  Frame,
  List,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { Sticker } from "@/components/ink/sticker";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { normalizedRect } from "@/lib/geometry/bbox";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { shownFor } from "@/lib/whiteboard/mind-map-layout";
import { objectWords } from "@/lib/whiteboard/object-words";
import { isHiddenFrom } from "@/lib/whiteboard/private-writing";
import { kindLabel, objectText } from "@/lib/whiteboard/search";
import { stampCounts, type StampCount } from "@/lib/whiteboard/stamps";
import { useAuthorsShown, useBoardSession } from "../hooks/use-board-session";
import { useBoardViewApi, useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import {
  boardList,
  filterList,
  OPEN_KEY,
  placeKey,
  type ListGroup,
  type ListPlace,
} from "../lib/board-list";
import { dismissBoardNote, useBoardNote } from "../lib/board-note";
import { useCanvasAuthor } from "../lib/canvas-author";
import type { GroupBy } from "../lib/group-by";
import { SORT_CHOICES } from "../lib/sort-choices";
import { useCanvasStore } from "../use-canvas-store";
import { authorOf } from "./author-tag";
import { MenuRow } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";
import { CanvasSheet } from "./canvas-sheet";
import {
  CardMark,
  DiamondMark,
  EllipseMark,
  ImageMark,
  MARK_PAINT,
  MindMapMark,
  RectMark,
  ShapesMark,
  StickyMark,
  TableMark,
  TextMark,
  TimerMark,
  TriangleMark,
  VoteMark,
  WidgetsMark,
} from "./tool-marks";

const FIELD =
  "min-w-0 flex-1 rounded-md border border-border bg-surface-deep px-3 text-sm text-text placeholder:text-sub focus:border-accent focus:outline-none focus-visible:ring-1 focus-visible:ring-accent pointer-coarse:text-base";
const BAR =
  "inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border px-2.5 text-sm text-text hover:bg-surface-deep disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:min-w-11";
/** The rows a list this long draws only as they're scrolled to. */
const SKIPS_UNSEEN = "[content-visibility:auto] [contain-intrinsic-size:auto_3.25rem]";
/**
 * The room that keeps a row in sight under the search and a section's heading.
 * In a sheet from the side (a phone held sideways) the field at the foot is over
 * the rows too.
 */
const LEAST = "[--list-least:8.5rem] [[data-sheet-placement=right]_&]:[--list-least:13.5rem]";
/**
 * Where those two stay as the rows scroll. With less room than that (100% is
 * the room) they scroll away with the rows: the place they'd stay is far above
 * it. On a touch screen the search stays while it's typed in, as the keyboard
 * makes any sheet short.
 */
const SEARCH_STAYS =
  "sticky top-[min(0px,(100%-var(--list-least))*99)] pointer-coarse:focus-within:top-0";
const HEADING_STAYS =
  "sticky top-[min(3.25rem,(100%-var(--list-least))*99)] pointer-coarse:top-[min(3.75rem,(100%-var(--list-least))*99)]";

/** What a row says, worked out once an object, not once a frame. */
interface RowFacts {
  words: string;
  /** What to say for one with no words of its own. */
  blank: string | null;
  kind: string;
  /** Under the words: what kind it is unless it's a note, who wrote it, votes. */
  about: string;
  /** Then the stamps on it, and its tags. */
  stamps: StampCount[];
  tags: string;
  color: string | null;
  comments: number;
}

function rowFacts(
  o: WhiteboardObject,
  ctx: { me: string | null; authors: boolean; votes: boolean; comments: number }
): RowFacts {
  const hidden = isHiddenFrom(o, ctx.me);
  const words = hidden ? "" : o.type === "image" ? (o.alt ?? "").trim() : objectWords(o);
  const kind = kindLabel(o);
  const author = ctx.authors && o.type === "sticky" ? authorOf(o, ctx.me) : null;
  const votes = ctx.votes && o.type === "sticky" ? (o.dotVotes ?? 0) : 0;
  return {
    words,
    blank: hidden
      ? "Hidden until the reveal"
      : words
        ? null
        : o.type === "sticky"
          ? "Empty note"
          : kind,
    kind,
    about: [
      o.type !== "sticky" && words ? kind : "",
      author ? `by ${author}` : "",
      votes > 0 ? `${votes} ${votes === 1 ? "vote" : "votes"}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    stamps: stampCounts(o),
    tags: (o.tags ?? []).map((t) => `#${t}`).join(" "),
    color: o.type === "sticky" || o.type === "card" ? (o.color ?? null) : null,
    comments: ctx.comments,
  };
}

/** A section as "Add a note to …" says it. */
const nameOf = (g: ListGroup) => (g.key === OPEN_KEY ? "the board" : g.name);

const NO_THREADS: readonly WhiteboardCommentThread[] = [];

export default function BoardListSheet({
  objects: live,
  threads = NO_THREADS,
  onClose,
}: {
  objects: readonly WhiteboardObject[];
  threads?: readonly WhiteboardCommentThread[];
  onClose: () => void;
}) {
  const edit = useOpenCanvasActions();
  const view = useBoardViewApi();
  const compact = useCompactBoard();
  const me = useCanvasAuthor()?.id ?? null;
  const authors = useAuthorsShown();
  // Before a dot vote's reveal nobody's count shows anywhere.
  const votes = useBoardSession((s) => !s.session?.vote || s.session.vote.revealed);
  const selection = useCanvasStore((s) => s.selection);
  const setSelection = useCanvasStore((s) => s.setSelection);
  // A drag on the board beside it moves things every frame; the list follows when there's time.
  const objects = useDeferredValue(live);

  const [query, setQuery] = useState("");
  const wanted = useDeferredValue(query.trim().toLowerCase());
  const [picking, setPicking] = useState(() => edit !== null && selection.length > 1);
  const [placeAt, setPlaceAt] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [status, setStatus] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const comments = useMemo(() => {
    const out = new Map<string, number>();
    for (const t of threads) {
      if (t.resolved || !t.objectId) continue;
      out.set(t.objectId, (out.get(t.objectId) ?? 0) + t.comments.length);
    }
    return out;
  }, [threads]);
  const groups = useMemo(() => boardList(objects), [objects]);
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const shown = useMemo(() => {
    if (!wanted) return groups;
    return filterList(groups, (o) => {
      if (isHiddenFrom(o, me)) return false;
      const author = authors && o.type === "sticky" ? authorOf(o, me) : null;
      const said = [objectWords(o), objectText(o), ...(o.tags ?? []).map((t) => `#${t}`), author];
      return said.some((s) => s?.toLowerCase().includes(wanted));
    });
  }, [groups, wanted, me, authors]);
  const found = shown.reduce((n, g) => n + g.rows.length, 0);

  const selected = useMemo(() => new Set(selection), [selection]);
  const listed = useMemo(() => new Set(groups.flatMap((g) => g.rows.map((o) => o.id))), [groups]);
  const ticked = selection.filter((id) => listed.has(id));
  const bar = edit !== null && picking && ticked.length > 0;
  useEffect(() => {
    if (picking && selection.length === 0) {
      setPicking(false);
      setNaming(false);
    }
  }, [picking, selection.length]);

  const places = groups.filter((g) => g.place !== null);
  const to = places.find((g) => g.key === placeAt) ?? places[0];

  const tick = useCallback(
    (id: string) => {
      const now = useCanvasStore.getState().selection;
      setSelection(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
      setPicking(true);
    },
    [setSelection]
  );
  const tickAll = (g: ListGroup) => {
    const now = useCanvasStore.getState().selection;
    const rows = new Set(g.rows.map((o) => o.id));
    const rest = now.filter((id) => !rows.has(id));
    setSelection(now.length - rest.length === rows.size ? rest : [...rest, ...Array.from(rows)]);
  };
  const go = useCallback(
    (id: string) => {
      const found = objects.find((x) => x.id === id);
      if (!found) return;
      const o = shownFor(found, objects);
      if (compact) onClose();
      setSelection([o.id]);
      view?.fitRect(normalizedRect(o), 0.5, 1);
    },
    [objects, compact, onClose, setSelection, view]
  );

  // The bar and the new frame's name go once their work is done, and focus
  // with them: it goes to a row, again when that row moves to its new
  // section (the list follows the board a moment later). With no row left,
  // to the section's + (searching, to the search).
  const returnTo = useRef<{ id: string | undefined; until: number } | null>(null);
  useEffect(() => {
    const row = returnTo.current;
    if (!row) return;
    if (Date.now() > row.until) returnTo.current = null;
    else if (!document.activeElement || document.activeElement === document.body) {
      const list = bodyRef.current;
      const to = row.id
        ? list?.querySelector<HTMLElement>(`[data-list-row="${CSS.escape(row.id)}"] button`)
        : (list?.querySelector<HTMLElement>("section button") ?? list?.querySelector("input"));
      to?.focus({ preventScroll: true });
    }
  });
  /** Call as the bar goes: focus to the first row ticked, or the one after what's deleted. */
  const leaveBar = (deleted = false) => {
    const rows = Array.from(
      bodyRef.current?.querySelectorAll<HTMLElement>("[data-list-row]") ?? [],
      (el) => el.dataset.listRow ?? ""
    );
    const first = Math.max(
      0,
      rows.findIndex((id) => selected.has(id))
    );
    const stays = (id: string) => !selected.has(id);
    const id = deleted
      ? (rows.slice(first).find(stays) ?? rows.slice(0, first).reverse().find(stays))
      : rows[first];
    returnTo.current = { id, until: Date.now() + 1500 };
  };

  const addHere = (g: ListGroup) => {
    setPlaceAt(g.key);
    fieldRef.current?.focus();
  };
  const add = (text: string): boolean => {
    if (!edit || !to?.place) return false;
    const ids = edit.addTo(to.place, nameOf(to), text);
    if (ids.length === 0) return false;
    setStatus(`${ids.length === 1 ? "Added" : `Added ${ids.length} notes`} to ${nameOf(to)}.`);
    setQuery("");
    // Once it's in the list: what was just written, in sight over the field.
    const last = ids[ids.length - 1];
    setTimeout(() => {
      bodyRef.current
        ?.querySelector(`[data-list-row="${CSS.escape(last)}"]`)
        ?.scrollIntoView?.({ block: "nearest" });
    }, 60);
    return true;
  };

  return (
    <CanvasSheet
      open
      escapeAnywhere
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="full"
      title={
        <>
          <List className="h-4 w-4 text-accent" aria-hidden="true" />
          List
          <span className="font-mono text-xs text-sub">
            {wanted ? `${found} of ${total}` : total}
          </span>
        </>
      }
      label="This board as a list"
      closeLabel="Close list"
      data-testid="board-list-sheet"
      footer={
        edit === null ? undefined : (
          <div className="border-t border-border">
            {compact && <SheetNote />}
            {bar ? (
              naming ? (
                <NameFrame
                  count={ticked.length}
                  onDone={(name) => {
                    leaveBar();
                    setNaming(false);
                    if (!name) return;
                    edit.moveToNewFrame(name, ticked);
                    setSelection([]);
                  }}
                />
              ) : (
                <PickedBar
                  ids={ticked}
                  objects={objects}
                  places={places}
                  onClear={() => {
                    leaveBar();
                    setSelection([]);
                  }}
                  // Moved, and the ticks go: the next lot is ticked from clean.
                  onMove={(place, name) => {
                    leaveBar();
                    edit.moveTo(place, name, ticked);
                    setSelection([]);
                  }}
                  onNewFrame={() => setNaming(true)}
                  onSort={(by) => {
                    leaveBar();
                    edit.groupBy(by);
                    setSelection([]);
                  }}
                  onEdit={(id) => {
                    if (compact) onClose();
                    const o = objects.find((x) => x.id === id);
                    if (o) view?.fitRect(normalizedRect(o), 0.5, 1);
                    edit.editObject(id);
                  }}
                  onDelete={() => {
                    leaveBar(true);
                    edit.deleteSelected();
                  }}
                />
              )
            ) : (
              to && <AddNote fieldRef={fieldRef} to={to} onAdd={add} />
            )}
          </div>
        )
      }
    >
      <div ref={bodyRef} className={cn(LEAST, "pb-3")}>
        <div className={cn(SEARCH_STAYS, "z-20 bg-surface p-2")}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sub"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search the list"
              placeholder="Search words, tags, people"
              autoComplete="off"
              enterKeyHint="search"
              className={cn(FIELD, "h-9 w-full pl-9 pointer-coarse:h-11")}
            />
          </div>
        </div>
        {shown.map((g) => (
          <Group
            key={g.key}
            group={g}
            adding={edit !== null && !bar && to?.key === g.key}
            onAdd={edit !== null && !bar && g.place && !wanted ? () => addHere(g) : undefined}
            all={bar && g.rows.length > 0 ? g.rows.every((o) => selected.has(o.id)) : null}
            onAll={() => tickAll(g)}
          >
            {g.rows.map((o) => (
              <Row
                key={o.id}
                object={o}
                me={me}
                authors={authors}
                votes={votes}
                comments={comments.get(o.id) ?? 0}
                on={selected.has(o.id)}
                onTick={edit !== null ? tick : undefined}
                onPress={bar ? tick : go}
                ticks={bar}
              />
            ))}
          </Group>
        ))}
        {total === 0 && !wanted && (
          <p className="px-4 py-2 text-sm text-sub">
            {edit
              ? "Nothing on the board yet. Write the first note below."
              : "Nothing on the board yet."}
          </p>
        )}
        {wanted && found === 0 && (
          <p className="px-4 py-2 text-sm text-sub">Nothing says “{query.trim()}”.</p>
        )}
      </div>
      <p role="status" className="sr-only">
        {status || (wanted ? `${found} of ${total} found` : "")}
      </p>
    </CanvasSheet>
  );
}

function Group({
  group,
  adding,
  onAdd,
  all,
  onAll,
  children,
}: {
  group: ListGroup;
  /** The field below adds here. */
  adding: boolean;
  onAdd?: () => void;
  /** While ticking: whether all of it is ticked; null when it isn't the time. */
  all: boolean | null;
  onAll: () => void;
  children: ReactNode;
}) {
  const id = `list-${group.key}`;
  const section = group.key !== OPEN_KEY;
  return (
    <section aria-labelledby={id}>
      <div
        className={cn(
          HEADING_STAYS,
          "z-10 flex min-h-9 items-center gap-2 border-b border-border bg-surface pl-3 pr-1.5"
        )}
      >
        <h3
          id={id}
          className="flex min-w-0 flex-1 items-baseline gap-2 text-sm font-semibold text-text"
        >
          {section && (
            <Frame className="h-3.5 w-3.5 shrink-0 self-center text-sub" aria-hidden="true" />
          )}
          <span className="truncate">{group.name}</span>
          <span className="font-mono text-xs font-normal text-sub">{group.rows.length}</span>
        </h3>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            aria-label={`Add a note to ${group.name}`}
            title="Add a note here"
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-surface-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:h-11 pointer-coarse:w-11",
              adding ? "text-accent" : "text-sub hover:text-text"
            )}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {all !== null && (
          <button
            type="button"
            onClick={onAll}
            aria-pressed={all}
            aria-label={`All of ${group.name}`}
            className={cn(
              "inline-flex h-8 shrink-0 items-center justify-center rounded-md px-3 text-sm font-semibold hover:bg-surface-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:h-11",
              all ? "text-text" : "text-accent"
            )}
          >
            All
          </button>
        )}
      </div>
      {group.rows.length > 0 && <ul aria-labelledby={id}>{children}</ul>}
    </section>
  );
}

/** What each thing is, in the mark of the tool that makes it. */
const KIND_MARKS: Partial<Record<WhiteboardObject["type"], LucideIcon>> = {
  sticky: StickyMark,
  card: CardMark,
  text: TextMark,
  rect: RectMark,
  ellipse: EllipseMark,
  diamond: DiamondMark,
  triangle: TriangleMark,
  diagramShape: ShapesMark,
  image: ImageMark,
  table: TableMark,
  mindMapNode: MindMapMark,
  timer: TimerMark,
  voting: VoteMark,
};

/** A card's paper, for its mark to lie on in the card's own colour. */
const CARD_PAPER = "M3.3 5.9Q12 5.3 20.8 5.7Q21.2 12 20.7 18.3Q12 18.7 3.4 18.4Q2.9 12 3.3 5.9Z";

/** A row's thing, drawn small, a note or a card in its own colour. Its words say which it is. */
function KindMark({ object: o, color }: { object: WhiteboardObject; color: string | null }) {
  const Mark = KIND_MARKS[o.type] ?? WidgetsMark;
  return (
    <span aria-hidden="true" className="relative -ml-0.5 h-5 w-5 shrink-0 text-text">
      {color && o.type === "card" && (
        <svg viewBox="0 0 24 24" className="absolute inset-0 h-full w-full" focusable="false">
          <path d={CARD_PAPER} fill={color} />
        </svg>
      )}
      <Mark
        className="relative h-full w-full"
        style={color ? ({ [MARK_PAINT]: color } as CSSProperties) : undefined}
      />
    </span>
  );
}

const Row = memo(function Row({
  object: o,
  me,
  authors,
  votes,
  comments,
  on,
  onTick,
  onPress,
  ticks,
}: {
  object: WhiteboardObject;
  me: string | null;
  authors: boolean;
  votes: boolean;
  comments: number;
  on: boolean;
  onTick?: (id: string) => void;
  onPress: (id: string) => void;
  /** A press on its words ticks it. */
  ticks: boolean;
}) {
  const f = rowFacts(o, { me, authors, votes, comments });
  const said = f.words || f.blank || f.kind;
  const hasAbout = f.about !== "" || f.stamps.length > 0 || f.tags !== "";
  return (
    <li
      data-list-row={o.id}
      className={cn("flex items-stretch", SKIPS_UNSEEN, on && "bg-accent/10", !onTick && "pl-1.5")}
    >
      {onTick && (
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          aria-label={said.slice(0, 80)}
          title={on ? "Untick" : "Tick, to move, sort or delete"}
          onClick={() => onTick(o.id)}
          className="flex w-10 shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent pointer-coarse:w-12"
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex h-5 w-5 items-center justify-center rounded border",
              on ? "border-accent bg-accent text-bg" : "border-sub/60"
            )}
          >
            {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={() => onPress(o.id)}
        title={ticks ? undefined : "Show it on the board"}
        className="flex min-h-11 min-w-0 flex-1 items-start gap-2.5 py-2 pl-1.5 pr-3 text-left hover:bg-surface-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <KindMark object={o} color={f.color} />
        <span className="min-w-0 flex-1">
          {o.type === "sticky" && <span className="sr-only">Sticky note: </span>}
          <span
            className={cn(
              "line-clamp-4 break-words text-sm leading-snug",
              f.words ? "text-text" : "italic text-sub"
            )}
          >
            {said}
          </span>
          {(hasAbout || f.comments > 0 || o.locked) && (
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-sub">
              <span className="sr-only">, </span>
              {hasAbout && (
                <span className="min-w-0 break-words">
                  {f.about}
                  {f.about && f.stamps.length > 0 && " · "}
                  {f.stamps.map(({ emoji, people }, i) => (
                    <span key={emoji} className="whitespace-nowrap">
                      {i > 0 && "  "}
                      <Sticker
                        emoji={emoji}
                        className="-my-1 h-[1.125rem] w-[1.125rem] align-middle print:hidden"
                      />
                      <span className="sr-only print:not-sr-only">{emoji}</span> {people.length}
                    </span>
                  ))}
                  {(f.about || f.stamps.length > 0) && f.tags && " · "}
                  {f.tags}
                </span>
              )}
              {f.comments > 0 && (
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="h-3 w-3" aria-hidden="true" />
                  {f.comments}
                  <span className="sr-only">{f.comments === 1 ? " comment" : " comments"}</span>
                </span>
              )}
              {o.locked && (
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Locked
                </span>
              )}
            </span>
          )}
        </span>
      </button>
    </li>
  );
});

/** The field that adds a note to section `to`. */
function AddNote({
  fieldRef,
  to,
  onAdd,
}: {
  fieldRef: RefObject<HTMLTextAreaElement>;
  to: ListGroup;
  onAdd: (text: string) => boolean;
}) {
  const [text, setText] = useState("");
  const lines = Math.min(4, text.split("\n").length);
  const label = to.place?.kind === "column" ? "Add a card to" : "Add a note to";
  const send = () => {
    if (text.trim() && onAdd(text)) setText("");
    fieldRef.current?.focus();
  };
  return (
    <div className="flex items-end gap-2 p-2">
      <textarea
        ref={fieldRef}
        rows={lines}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          send();
        }}
        aria-label={`${label} ${nameOf(to)}`}
        placeholder={`${label} ${nameOf(to)}`}
        enterKeyHint="done"
        className={cn(FIELD, "resize-none py-2 leading-5 pointer-coarse:py-3")}
      />
      <button
        type="button"
        onClick={send}
        disabled={!text.trim()}
        className="inline-flex h-9 shrink-0 items-center justify-center rounded-md bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90 disabled:opacity-40 pointer-coarse:h-12"
      >
        Add
      </button>
    </div>
  );
}

function PickedBar({
  ids,
  objects,
  places,
  onClear,
  onMove,
  onNewFrame,
  onSort,
  onEdit,
  onDelete,
}: {
  ids: readonly string[];
  objects: readonly WhiteboardObject[];
  places: readonly ListGroup[];
  onClear: () => void;
  onMove: (place: ListPlace, name: string) => void;
  onNewFrame: () => void;
  onSort: (by: GroupBy) => void;
  onEdit: (id: string) => void;
  onDelete: () => void;
}) {
  const portal = useBoardPortal();
  const edit = useOpenCanvasActions();
  const [sorts, setSorts] = useState<GroupBy[]>([]);
  const picked = useMemo(() => {
    const want = new Set(ids);
    return objects.filter((o) => want.has(o.id));
  }, [ids, objects]);
  // A column takes cards; a note has no place in one.
  const cards = picked.length > 0 && picked.every((o) => o.type === "card");
  const one = ids.length === 1 ? ids[0] : null;
  const goes = places.filter((g) => g.place?.kind !== "column" || cards);
  return (
    <div role="group" aria-label="What’s ticked" className="flex items-center gap-1.5 p-2">
      <button type="button" onClick={onClear} aria-label="Untick all" className={cn(BAR, "px-0")}>
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="min-w-0 flex-1 truncate text-sm text-text" aria-live="polite">
        {ids.length} ticked
      </span>
      {one && (
        <button type="button" onClick={() => onEdit(one)} aria-label="Edit" className={BAR}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      <button type="button" onClick={onDelete} aria-label="Delete" className={BAR}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
      <DropdownMenu
        modal={false}
        onOpenChange={(open) => {
          if (open) setSorts(edit?.sorts() ?? []);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-sm font-semibold text-bg hover:bg-accent/90 pointer-coarse:h-11"
          >
            Move to…
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="end"
          collisionPadding={8}
          container={portal ?? undefined}
          className="max-h-[min(34rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto border-border bg-surface"
        >
          <DropdownMenuLabel className="text-xs text-sub">Move to</DropdownMenuLabel>
          {goes.map(
            (g) =>
              g.place && (
                <MenuRow
                  key={placeKey(g.place)}
                  icon={g.key === OPEN_KEY ? ArrowRight : Frame}
                  onSelect={() => g.place && onMove(g.place, g.name)}
                >
                  {g.key === OPEN_KEY ? "Out of the frames" : g.name}
                </MenuRow>
              )
          )}
          <MenuRow icon={FolderPlus} onSelect={onNewFrame}>
            New frame…
          </MenuRow>
          {sorts.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-sub">Sort into groups</DropdownMenuLabel>
              {SORT_CHOICES.filter((c) => sorts.includes(c.by)).map((c) => (
                <MenuRow key={c.by} icon={c.icon} onSelect={() => onSort(c.by)}>
                  {c.label}
                </MenuRow>
              ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** The new frame's name, in the bar's place: Enter makes it, Escape goes back. */
function NameFrame({ count, onDone }: { count: number; onDone: (name: string | null) => void }) {
  const [name, setName] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  // After the menu that asked for it has handed focus back.
  useEffect(() => {
    const timer = setTimeout(() => ref.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <form
      className="flex items-center gap-2 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(name.trim() || null);
      }}
    >
      <button
        type="button"
        onClick={() => onDone(null)}
        aria-label="No new frame"
        className={cn(BAR, "px-0")}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <input
        ref={ref}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          e.preventDefault();
          onDone(null);
        }}
        aria-label={`Name the new frame for ${count} ${count === 1 ? "thing" : "things"}`}
        placeholder="Name the new frame"
        enterKeyHint="done"
        className={cn(FIELD, "h-9 pointer-coarse:h-11")}
      />
      <button
        type="submit"
        disabled={!name.trim()}
        className="inline-flex h-9 shrink-0 items-center rounded-md bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90 disabled:opacity-40 pointer-coarse:h-11"
      >
        Make it
      </button>
    </form>
  );
}

/** The board's note ("Moved 3 objects to Went well · Undo"), which this sheet stands over. */
function SheetNote() {
  const note = useBoardNote();
  if (!note) return null;
  return (
    <div className="flex items-center gap-2 border-b border-border bg-surface-deep py-1 pl-3 pr-1.5 text-xs text-text">
      <span className="min-w-0 flex-1 break-words py-1.5">{note.text}</span>
      {note.action && (
        <button
          type="button"
          aria-label={note.action.name}
          onClick={() => {
            note.action?.onClick();
            dismissBoardNote(note);
          }}
          className="inline-flex h-9 shrink-0 items-center rounded-md px-3 text-sm font-semibold text-accent hover:bg-accent/10 pointer-coarse:h-11"
        >
          {note.action.label}
        </button>
      )}
    </div>
  );
}
