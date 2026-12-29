/**
 * Retro action items across every retro — the current board and the
 * archives — as one list a Scrum master can follow up. Pure: the caller
 * supplies today's date and a way to ask a hand-off target whether it is
 * finished (an impediment resolved, a Kanban card in Done, a story done),
 * so the page, the cockpit and the agent read the same list.
 */

import type {
  HandoffLink,
  HandoffRef,
  HandoffRouteId,
  Impediment,
  KanbanBoard,
  RetroBoard,
  RetroCard,
  Story,
} from "@/lib/stores/workspace-types";
import { pastRetros } from "@/app/(tools)/retro/archive";
import { isResolved } from "@/lib/impediments/model";
import { todayIso } from "@/lib/sprints/series";
import { isExampleId } from "@/lib/utils/example-id";
import { RETRO_CARD_MAX, RETRO_CURRENT_ID, newestArchivedRetro } from "./board";
import { carriedLine, carryOf, carryText, type Carry } from "./carried";
import { isOverallRetro } from "./overall-format";

export { RETRO_CURRENT_ID };

/**
 * Where a retro action can be sent, in menu order: the impediments log, the
 * Flow board, or the backlog as a story (which Sprint Planning then plans
 * into a sprint). The Retro board, "Actions from the last retro" and Retro
 * Actions all offer these.
 */
export const RETRO_ACTION_ROUTES: readonly HandoffRouteId[] = [
  "impediment",
  "kanban",
  "backlog-story",
];

/** The workspace data a hand-off target is looked up in. */
export interface TargetData {
  impediments?: readonly Impediment[];
  kanbanBoards?: readonly KanbanBoard[];
  stories?: readonly Story[];
}

/**
 * Whether a hand-off target is finished, read from plain workspace data: an
 * impediment resolved, a Kanban card in Done, a story done. The pages ask
 * the hand-off routes (lib/handoffs), which read the browser's store; an
 * agent's server copy has no store to ask, so it reads the same three rules
 * here. A target that is gone (a deleted story) is never done, so its action
 * reads as open again.
 */
export function targetDoneIn(data: TargetData): (link: HandoffLink) => boolean {
  return (link) => {
    if (link.route === "impediment") {
      const found = (data.impediments ?? []).find((i) => i.id === link.targetId);
      return Boolean(found && isResolved(found));
    }
    if (link.route === "kanban") {
      return (data.kanbanBoards ?? []).some((b) =>
        b.cards.some((c) => c.id === link.targetId && c.column === "done")
      );
    }
    if (link.route === "backlog-story") {
      return (data.stories ?? []).some((s) => s.id === link.targetId && s.status === "done");
    }
    return false;
  };
}

/**
 * When a finished hand-off target was finished: the day the impediment was
 * resolved, or when the card or story was moved to done. Undefined while it
 * isn't finished, or when no day was kept.
 */
export function targetDoneOnIn(data: TargetData): (link: HandoffLink) => string | undefined {
  const finished = targetDoneIn(data);
  return (link) => {
    if (!finished(link)) return undefined;
    if (link.route === "impediment") {
      return (data.impediments ?? []).find((i) => i.id === link.targetId)?.resolvedAt;
    }
    if (link.route === "kanban") {
      const cards = (data.kanbanBoards ?? []).flatMap((b) => b.cards);
      return cards.find((c) => c.id === link.targetId)?.completedAt;
    }
    return (data.stories ?? []).find((s) => s.id === link.targetId)?.doneAt;
  };
}

/**
 * Whether a card is the team's: example cards loaded onto a real board are
 * not. An example board (a tool's read-only preview) is read as it is.
 */
function isTeamCard(board: Pick<RetroBoard, "id">, card: Pick<RetroCard, "id">): boolean {
  return isExampleId(board.id) || !isExampleId(card.id);
}

/** Ids of cards that were carried onto a later board, anywhere: the later copy is the live one. */
function carriedIds(boards: readonly RetroBoard[]): Set<string> {
  const out = new Set<string>();
  for (const b of boards) for (const c of b.cards) if (c.carriedFrom) out.add(c.carriedFrom);
  return out;
}

/** Explain each live destination separately. One resolved target is enough
 * for follow-through, whereas any other target can still require work. */
export interface ActionDestination {
  link: HandoffLink;
  status: "done" | "open" | "removed";
  title?: string;
}
export function actionDestinations(
  links: readonly HandoffLink[],
  data: TargetData,
  done = targetDoneIn(data)
): ActionDestination[] {
  return links
    .filter((l) => RETRO_ACTION_ROUTES.includes(l.route))
    .map((link) => {
      const target =
        link.route === "impediment"
          ? data.impediments?.find((i) => i.id === link.targetId)
          : link.route === "kanban"
            ? data.kanbanBoards
                ?.find((b) => b.cards.some((c) => c.id === link.targetId))
                ?.cards.find((c) => c.id === link.targetId)
            : data.stories?.find((s) => s.id === link.targetId);
      const title = target?.title;
      return {
        link,
        status: done(link) ? "done" : target || isExampleId(link.targetId) ? "open" : "removed",
        ...(title ? { title } : {}),
      };
    });
}

export interface RetroAction {
  /** The card id. */
  id: string;
  boardId: string;
  /** "Current retro", or the archived retro's format and date. */
  retroLabel: string;
  /** When the retro was archived; absent on the current board. */
  archivedAt?: string;
  current: boolean;
  text: string;
  assignee: string;
  dueDate?: string;
  /** Marked done on the card. */
  done: boolean;
  doneAt?: string;
  /** Done because a linked target finished (not marked on the card). */
  closedByTarget: boolean;
  /** Open and past its due date. */
  overdue: boolean;
  sentTo: HandoffLink[];
  carriedFrom?: string;
  /** Only on a carried action: how often, since when, and both as the row says them. */
  carry?: Carry & { text: string };
  /** The item another tool sent this from (a parked point, a countermeasure). */
  sourceRef?: HandoffRef;
}

export interface CollectOptions {
  /** YYYY-MM-DD, local. */
  today: string;
  /** Whether a hand-off target has finished; false when unknown. */
  targetDone?: (link: HandoffLink) => boolean;
}

/** "Current retro", or the archived retro's format and date. */
export function retroLabel(board: RetroBoard): string {
  if (!board.archivedAt) return "Current retro";
  const name = board.format?.name ?? "Retro";
  const d = new Date(board.archivedAt);
  const day = Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "";
  return day ? `${name} · ${day}` : name;
}

/** Whether an action counts as finished: marked done, or its target is. */
export function isActionDone(
  card: RetroCard,
  targetDone?: (link: HandoffLink) => boolean
): boolean {
  if (card.done) return true;
  return Boolean(targetDone && (card.sentTo ?? []).some((l) => targetDone(l)));
}

/**
 * How an action sent to a retro stands, from the id of the card the send
 * made: "done" once that card or a copy carried onto a later retro is
 * (marked, or through its own hand-off, as Retro Actions reads it), "gone"
 * when no board has any of them.
 */
export function sentActionState(
  boards: readonly RetroBoard[] | undefined,
  cardId: string,
  targetDone?: (link: HandoffLink) => boolean
): "gone" | "live" | "done" {
  const line = carriedLine(boards, cardId);
  if (line.length === 0) return "gone";
  return line.some((c) => isActionDone(c, targetDone)) ? "done" : "live";
}

/**
 * Every action item, the current board's first, then the archives newest
 * first. An action that was carried onto a later board (the current one or
 * an archive) is left out: the carried copy is the live one. Example cards
 * on a real board are left out too.
 */
export function collectRetroActions(
  boards: readonly RetroBoard[],
  { today, targetDone }: CollectOptions
): RetroAction[] {
  const current = boards.find((b) => b.id === RETRO_CURRENT_ID && !b.archivedAt);
  const carried = carriedIds(boards);
  const ordered = [...(current ? [current] : []), ...pastRetros(boards)];
  const out: RetroAction[] = [];
  for (const board of ordered) {
    const label = retroLabel(board);
    for (const card of board.cards) {
      if (!card.isActionItem || !isTeamCard(board, card)) continue;
      if (carried.has(card.id)) continue;
      const carry = carryOf(boards, card);
      const closedByTarget = !card.done && isActionDone(card, targetDone);
      const done = card.done === true || closedByTarget;
      out.push({
        id: card.id,
        boardId: board.id,
        retroLabel: label,
        archivedAt: board.archivedAt,
        current: !board.archivedAt,
        text: card.text,
        assignee: card.assignee ?? "",
        dueDate: card.dueDate,
        done,
        doneAt: card.doneAt,
        closedByTarget,
        overdue: !done && typeof card.dueDate === "string" && card.dueDate < today,
        sentTo: card.sentTo ?? [],
        carriedFrom: card.carriedFrom,
        ...(carry ? { carry: { ...carry, text: carryText(carry, today) } } : {}),
        sourceRef: card.sourceRef,
      });
    }
  }
  return out;
}

export interface RetroActionSummary {
  open: number;
  overdue: number;
  done: number;
}

export function summarizeRetroActions(actions: readonly RetroAction[]): RetroActionSummary {
  let open = 0;
  let overdue = 0;
  let done = 0;
  for (const a of actions) {
    if (a.done) done++;
    else {
      open++;
      if (a.overdue) overdue++;
    }
  }
  return { open, overdue, done };
}

export type RetroActionPatch = Partial<
  Pick<RetroCard, "done" | "doneAt" | "dueDate" | "assignee" | "text">
>;

/**
 * The board with `patch` applied to one card. A field set to `undefined` is
 * removed. Returns null when the card isn't on the board.
 */
export function withActionPatch(
  board: RetroBoard,
  cardId: string,
  patch: RetroActionPatch
): RetroBoard | null {
  if (!board.cards.some((c) => c.id === cardId)) return null;
  return {
    ...board,
    cards: board.cards.map((c) => {
      if (c.id !== cardId) return c;
      const next: RetroCard = { ...c };
      for (const [key, value] of Object.entries(patch) as [keyof RetroActionPatch, unknown][]) {
        if (value === undefined) delete next[key];
        else (next as unknown as Record<string, unknown>)[key] = value;
      }
      return next;
    }),
  };
}

/** Mark an action done (or open again), stamping `doneAt`. */
export function withActionDone(
  board: RetroBoard,
  cardId: string,
  done: boolean,
  now: string = new Date().toISOString()
): RetroBoard | null {
  return withActionPatch(
    board,
    cardId,
    done ? { done: true, doneAt: now } : { done: undefined, doneAt: undefined }
  );
}

/* ── Follow-through per retro ─────────────────────────────────────────── */

export interface RetroFollowThrough {
  boardId: string;
  retroLabel: string;
  archivedAt?: string;
  sprintId?: string;
  /** Action items agreed on that board (example cards on a real board left out). */
  agreed: number;
  /** Done on the card, by its hand-off target, or through a carried copy that got done. */
  done: number;
  /** Not done, but carried onto a later board. */
  carried: number;
  /** agreed − done − carried. */
  open: number;
  /** done ÷ agreed; null when nothing was agreed. */
  rate: number | null;
  /**
   * Of `agreed`, the ones carried here from an earlier retro; only on
   * followThroughByRetro's rows, and only when there are some: rateRetros
   * counts each on the retro that agreed it.
   */
  fromEarlier?: number;
}

/** A retro as the team's rate counts it (rateRetros): also when each action got done. */
export interface RatedRetro extends RetroFollowThrough {
  /**
   * When each done action got done, in days after the retro was archived
   * (below 0: before it), soonest first. Done ones with no known day are
   * counted in `undated` instead.
   */
  doneAfter: number[];
  undated: number;
}

export interface FollowThroughOptions {
  /** Whether a hand-off target has finished; false when unknown. */
  targetDone?: (link: HandoffLink) => boolean;
  /** When a finished target was finished (targetDoneOnIn). */
  targetDoneOn?: (link: HandoffLink) => string | undefined;
}

const DAY_MS = 86_400_000;

/** A stored day or time in milliseconds: a day alone is read as its local noon. NaN when it isn't one. */
export function timeOf(value: string | undefined): number {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12).getTime();
  return Date.parse(value ?? "");
}

/** Whether a retro closed after something was finished on `on`; on that same day when only the day is known, it isn't sure, so no. */
export function closedAfter(board: Pick<RetroBoard, "archivedAt">, on: string): boolean {
  const closed = Date.parse(board.archivedAt ?? "");
  if (!Number.isFinite(closed)) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(on) ? todayIso(new Date(closed)) > on : closed > timeOf(on);
}

/** How an action ended. */
export interface ActionFinish {
  done: boolean;
  /** The first known day (YYYY-MM-DD) or time it was finished; absent when none was kept. */
  on?: string;
  /** The retro its finished card is on: its own, or the one a copy was carried to. */
  board?: RetroBoard;
}

/**
 * Reads how an action ended: ticked, finished in the tool it was sent to,
 * or done on a copy carried onto a later board, whichever is known first.
 */
export function actionFinisher(
  boards: readonly RetroBoard[],
  { targetDone, targetDoneOn }: FollowThroughOptions = {}
): (card: RetroCard, board: RetroBoard) => ActionFinish {
  const copies = new Map<string, { card: RetroCard; board: RetroBoard }[]>();
  for (const board of boards) {
    for (const card of board.cards) {
      if (!card.carriedFrom) continue;
      copies.set(card.carriedFrom, [...(copies.get(card.carriedFrom) ?? []), { card, board }]);
    }
  }
  const read = (card: RetroCard, board: RetroBoard, seen: Set<string>): ActionFinish => {
    if (seen.has(card.id)) return { done: false };
    seen.add(card.id);
    const done = isActionDone(card, targetDone);
    const days = [
      ...(card.done ? [card.doneAt] : []),
      ...(done ? (card.sentTo ?? []).map((l) => targetDoneOn?.(l)) : []),
    ];
    const ends: ActionFinish[] = [
      ...days.map((on) => ({ done, on, board })),
      ...(copies.get(card.id) ?? []).map((copy) => read(copy.card, copy.board, seen)),
    ];
    const known = ends
      .filter((e) => e.done && Number.isFinite(timeOf(e.on)))
      .sort((a, b) => timeOf(a.on) - timeOf(b.on));
    return known[0] ?? { done: done || ends.some((e) => e.done) };
  };
  return (card, board) => read(card, board, new Set());
}

/**
 * How each archived retro's actions turned out, oldest first: a Scrum
 * master's "do we do what we agree?". An action carried onto a later board
 * counts as done when a copy down the chain got done, else as carried.
 * `counts` leaves a card out of its board's row.
 */
function followThroughRows(
  boards: readonly RetroBoard[],
  opts: FollowThroughOptions,
  counts: (card: RetroCard) => boolean
): RatedRetro[] {
  const finish = actionFinisher(boards, opts);
  const wasCarried = carriedIds(boards);
  return [...pastRetros(boards)].reverse().map((board) => {
    const archived = timeOf(board.archivedAt);
    const doneAfter: number[] = [];
    let agreed = 0;
    let done = 0;
    let carried = 0;
    let undated = 0;
    for (const card of board.cards) {
      if (!card.isActionItem || !isTeamCard(board, card) || !counts(card)) continue;
      agreed++;
      const end = finish(card, board);
      if (end.done) {
        done++;
        const after = (timeOf(end.on) - archived) / DAY_MS;
        if (Number.isFinite(after)) doneAfter.push(after);
        else undated++;
      } else if (wasCarried.has(card.id)) carried++;
    }
    return {
      boardId: board.id,
      retroLabel: retroLabel(board),
      archivedAt: board.archivedAt,
      ...(board.sprintId ? { sprintId: board.sprintId } : {}),
      agreed,
      done,
      carried,
      open: agreed - done - carried,
      rate: agreed > 0 ? done / agreed : null,
      doneAfter: doneAfter.sort((x, y) => x - y),
      undated,
    };
  });
}

/** Ids of the action items on these boards, example cards on a real board left out. */
function actionIds(boards: readonly RetroBoard[]): Set<string> {
  return new Set(
    boards.flatMap((b) =>
      b.cards.filter((c) => c.isActionItem && isTeamCard(b, c)).map((c) => c.id)
    )
  );
}

/**
 * Every archived retro's actions as they stand on its board, the ones
 * carried in from an earlier retro included (`fromEarlier`): what the Retro
 * board's "Last retro's actions" reads. For the team's rate, use
 * `rateRetros`.
 */
export function followThroughByRetro(
  boards: readonly RetroBoard[],
  opts: FollowThroughOptions = {}
): RetroFollowThrough[] {
  const agreed = actionIds(boards);
  const byId = new Map(boards.map((b) => [b.id, b]));
  return followThroughRows(boards, opts, () => true).map((row) => {
    const board = byId.get(row.boardId);
    const fromEarlier = (board?.cards ?? []).filter(
      (c) => c.isActionItem && isTeamCard(board!, c) && c.carriedFrom && agreed.has(c.carriedFrom)
    ).length;
    return { ...followThroughCounts(row), ...(fromEarlier > 0 ? { fromEarlier } : {}) };
  });
}

/** The counts alone, without when each action got done. */
export function followThroughCounts(row: RatedRetro): RetroFollowThrough {
  const counts: Partial<RatedRetro> & RetroFollowThrough = { ...row };
  delete counts.doneAfter;
  delete counts.undated;
  return counts;
}

/**
 * The retros that can be rated, and the one still being followed up: the
 * board quick add files to (quickAddBoard). That is the current retro while
 * there is one, which isn't in `rows` at all, else the newest archive, whose
 * actions may be a day old: rating it would pull the rate down for actions
 * that have barely started. A retro is rated once the next one starts.
 */
export function settleRetros<T extends RetroFollowThrough>(
  rows: readonly T[],
  followingUp: Pick<RetroBoard, "id" | "archivedAt"> | undefined
): { settled: T[]; pending?: T } {
  const pending = followingUp?.archivedAt
    ? rows.find((r) => r.boardId === followingUp.id)
    : undefined;
  return pending ? { settled: rows.filter((r) => r !== pending), pending } : { settled: [...rows] };
}

/**
 * The team's retros as its follow-through is worked out from them, the same
 * for Retro Actions, Sprint Metrics, the next step and Amr:
 *
 *   - an action carried from retro to retro counts once, on the retro that
 *     agreed it (on the first copy left, once that retro is gone);
 *   - an overall retro's actions are several teams', so they stay out of
 *     this team's rate, and starting one doesn't settle the team's newest
 *     retro either;
 *   - the retro still being followed up is `pending` (settleRetros).
 */
export function rateRetros(
  boards: readonly RetroBoard[],
  opts: FollowThroughOptions = {}
): { settled: RatedRetro[]; pending?: RatedRetro } {
  const team = boards.filter((b) => !isOverallRetro(b));
  const agreedHere = actionIds(team);
  const ofTeam = new Set(team.map((b) => b.id));
  const rows = followThroughRows(
    boards,
    opts,
    (card) => !card.carriedFrom || !agreedHere.has(card.carriedFrom)
  ).filter((r) => ofTeam.has(r.boardId));
  return settleRetros(rows, quickAddBoard(team));
}

/* ── Adding an action outside the board ───────────────────────────────── */

export interface NewRetroAction {
  text: string;
  assignee?: string;
  /** "YYYY-MM-DD". */
  dueDate?: string;
}

/** An action-item card for `input` in `columnKey`. */
export function actionCard(
  input: NewRetroAction,
  columnKey: string,
  id: string = crypto.randomUUID()
): RetroCard {
  const assignee = (input.assignee ?? "").trim();
  return {
    id,
    columnKey,
    text: input.text.trim().slice(0, RETRO_CARD_MAX),
    votes: 0,
    groupedWith: null,
    isActionItem: true,
    assignee,
    discussing: false,
    ...(input.dueDate ? { dueDate: input.dueDate } : {}),
  };
}

/**
 * The board a quick-added action goes on: the current retro while there is
 * one, else the newest archived retro (the one being followed up). None:
 * there is no retro to add it to.
 */
export function quickAddBoard(boards: readonly RetroBoard[]): RetroBoard | undefined {
  return (
    boards.find((b) => b.id === RETRO_CURRENT_ID && !b.archivedAt) ?? newestArchivedRetro(boards)
  );
}

/** The board with `card` added at the end. */
export function withAddedAction(board: RetroBoard, card: RetroCard): RetroBoard {
  return { ...board, cards: [...board.cards, card] };
}
