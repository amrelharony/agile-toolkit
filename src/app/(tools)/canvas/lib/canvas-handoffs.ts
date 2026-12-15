/**
 * Send to… (canvas round 2 PR 8): a board's stickies and cards sent on to
 * the rest of the toolkit (a retro action, a backlog story, an impediment,
 * a decision record, a risk) through the hand-off routes (lib/handoffs),
 * whose toast and Undo come with them.
 *
 * Where an object went is read from the targets themselves: each keeps the
 * `sourceRef` it was sent with ({ tool: "canvas", id: object, doc: board }).
 * So no object carries a new field (a room can hold older clients), a send
 * shows on every screen the workspace syncs to, and a target deleted in its
 * own tool frees its object to go again and takes its badge away.
 *
 * Pure: the dialog (components/send-to-dialog) and the badge read these.
 */

import type { HandoffLink, HandoffRef, HandoffSource } from "@/lib/handoffs/types";
import type {
  WhiteboardCard,
  WhiteboardObject,
  WhiteboardSticky,
} from "@/lib/stores/workspace-types";
import { privateAuthor } from "@/lib/whiteboard/private-writing";
import { stripRichHtmlTags } from "@/lib/whiteboard/search";
import { isRichHtml } from "./object-render-utils";
import { isSprintBoard, isStoryMapBoard, liveContainerOf } from "./live-board-ids";

/** The hand-off source tool a board's sends name (lib/handoffs/sources). */
export const CANVAS_HANDOFF_TOOL = "canvas";

/** The routes Send to… offers, in its order. */
export type CanvasSendRouteId =
  | "retro-action"
  | "backlog-story"
  | "impediment"
  | "decision"
  | "risk";

export interface CanvasSendRoute {
  id: CanvasSendRouteId;
  /** As the dialog lists it. */
  label: string;
  /** What it becomes there, under the label. */
  hint: string;
  /** As the badge names it: "→ Backlog". */
  badge: string;
}

export const CANVAS_SEND_ROUTES: readonly CanvasSendRoute[] = [
  {
    id: "retro-action",
    label: "Retro action",
    hint: "An action on the current retro, with its owner and due date",
    badge: "Retro action",
  },
  {
    id: "backlog-story",
    label: "Backlog story",
    hint: "A story in the backlog, with its owner, points and tags",
    badge: "Backlog",
  },
  {
    id: "impediment",
    label: "Impediment",
    hint: "Raised in the impediment log",
    badge: "Impediment",
  },
  {
    id: "decision",
    label: "Decision",
    hint: "A proposed record in the Decision Log",
    badge: "Decision",
  },
  {
    id: "risk",
    label: "Risk",
    hint: "In the Risk Register, rated for how likely it is and its impact",
    badge: "Risk",
  },
];

const ROUTE_BY_ID = new Map(CANVAS_SEND_ROUTES.map((r) => [r.id, r]));

export function canvasSendRoute(id: CanvasSendRouteId): CanvasSendRoute {
  return ROUTE_BY_ID.get(id)!;
}

/** Whether Send to… takes `o`: a sticky or a card, the board's words. */
export function isSendable(o: WhiteboardObject): o is WhiteboardSticky | WhiteboardCard {
  return o.type === "sticky" || o.type === "card";
}

/** A sticky's words as plain lines, its editor's markup taken off. */
function stickyLines(content: string): string[] {
  const text = isRichHtml(content) ? stripRichHtmlTags(content) : content;
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/** A due date as a day (YYYY-MM-DD), or undefined for none. */
function dueDay(due: string | undefined): string | undefined {
  return typeof due === "string" && /^\d{4}-\d{2}-\d{2}/.test(due) ? due.slice(0, 10) : undefined;
}

/**
 * What `o` hands over: a sticky's first line is its title and the rest its
 * description; a card gives its title, description, assignee (the owner),
 * points, due day and tags. `rating`: a risk's likelihood and impact, which
 * the board doesn't keep and the dialog asks for. `route`: where it goes,
 * when that changes what goes (onRoute).
 */
export function handoffSourceOf(
  o: WhiteboardSticky | WhiteboardCard,
  boardId: string,
  rating?: { likelihood?: number; impact?: number },
  route?: CanvasSendRouteId
): HandoffSource {
  const src = sourceOf(o, boardId, rating);
  return route ? onRoute(src, route) : src;
}

/**
 * `src` as `route` takes it. A retro action is one line of text with no
 * notes (lib/handoffs/targets/retro-board), so the rest of a sticky's lines
 * and a card's notes join its title ("Improve onboarding — Pair each new
 * joiner for a week") rather than being lost; the card ends in "…" past its
 * limit, and its source link leads back to the whole.
 */
function onRoute(src: HandoffSource, route: CanvasSendRouteId): HandoffSource {
  // A card with notes and no title stays one with no text, as on every route.
  if (route !== "retro-action" || !src.title || !src.description) return src;
  const { description, ...rest } = src;
  const more = description
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return { ...rest, title: [src.title, ...more].join(" — ") };
}

function sourceOf(
  o: WhiteboardSticky | WhiteboardCard,
  boardId: string,
  rating?: { likelihood?: number; impact?: number }
): HandoffSource {
  const sourceRef: HandoffRef = { tool: CANVAS_HANDOFF_TOOL, id: o.id, doc: boardId };
  const tags = (o.tags ?? []).filter((t) => typeof t === "string" && t.trim() !== "");
  const base = {
    sourceRef,
    ...(tags.length > 0 ? { tags } : {}),
    ...(rating?.likelihood ? { likelihood: rating.likelihood } : {}),
    ...(rating?.impact ? { impact: rating.impact } : {}),
  };
  if (o.type === "sticky") {
    const [title = "", ...rest] = stickyLines(o.content ?? "");
    return { ...base, title, ...(rest.length > 0 ? { description: rest.join("\n") } : {}) };
  }
  const description = (o.description ?? "").trim();
  const owner = (o.assignee ?? "").trim();
  const due = dueDay(o.due);
  return {
    ...base,
    title: (o.title ?? "").trim(),
    ...(description ? { description } : {}),
    ...(owner ? { owner } : {}),
    ...(typeof o.points === "number" && Number.isFinite(o.points) ? { points: o.points } : {}),
    ...(due ? { due } : {}),
  };
}

/** Why an object can't go: its preview row's note, and the summary's words for one and for more. */
const BLOCKS = {
  story: { note: "Already a story", one: "already a story", many: "already stories" },
  risk: { note: "Already a risk", one: "already a risk", many: "already risks" },
  storyMap: {
    note: "Send it from Story Mapper",
    one: "to send from Story Mapper",
    many: "to send from Story Mapper",
  },
  hidden: { note: "Hidden until reveal", one: "hidden until reveal", many: "hidden until reveal" },
} as const;

/** The ids of the stories and risks the workspace holds: what an object's link can still lead to. */
export interface CanvasHeldIds {
  stories: ReadonlySet<string>;
  risks: ReadonlySet<string>;
}

/** `ws`'s story and risk ids, for sendBlock. */
export function canvasHeldIds(ws: {
  stories?: readonly { id: string }[];
  risks?: readonly { id: string }[];
}): CanvasHeldIds {
  return {
    stories: new Set((ws.stories ?? []).map((s) => s.id)),
    risks: new Set((ws.risks ?? []).map((r) => r.id)),
  };
}

/**
 * Whether `o` mirrors an item of `tools` (an import, a live board's card)
 * that is still in `held`: its own sourceRef names one that exists.
 */
const mirrors = (o: WhiteboardObject, held: ReadonlySet<string>, ...tools: string[]): boolean =>
  !!o.sourceRef?.entityId && tools.includes(o.sourceRef.tool) && held.has(o.sourceRef.entityId);

/**
 * Why `o` can't go on `route` whatever is chosen, or null: it is there
 * already. A story imported onto the board (Import → Stories) or a live
 * board's card that is one (a Sprint board's, a sent Story map card's)
 * is a backlog story already, and an imported risk is in the Risk Register;
 * their sourceRef says which, and sending them would make a second. Only
 * while that story or risk is still there (`held`): a removal clears the
 * link (workspace-store), but one from before that cascade can outlive it
 * (board-insights' card-disconnected), and the board has no way to unlink
 * it, so a gone item never holds its object back. A Story map card not yet
 * a story goes to the backlog from Story Mapper, which keeps the link and
 * never offers it again; from here it would. A private note (private
 * writing, lib/whiteboard/private-writing) goes nowhere until the reveal:
 * a teammate's has no words here, and its writer's are theirs alone.
 */
export function sendBlock(
  o: WhiteboardObject,
  route: CanvasSendRouteId,
  byId: ReadonlyMap<string, WhiteboardObject>,
  held: CanvasHeldIds
): string | null {
  if (privateAuthor(o) !== undefined) return BLOCKS.hidden.note;
  if (route === "backlog-story") {
    // "backlog": the canvas wizard's older name for a story link.
    if (mirrors(o, held.stories, "story", "backlog")) return BLOCKS.story.note;
    const live = liveContainerOf(o.id, byId);
    // A Sprint board's cards are its sprint's stories, kept in step by
    // lib/live-boards, which takes a card off when its story goes.
    if (isSprintBoard(live)) return BLOCKS.story.note;
    if (isStoryMapBoard(live)) return BLOCKS.storyMap.note;
  }
  if (route === "risk" && mirrors(o, held.risks, "risk")) return BLOCKS.risk.note;
  return null;
}

/** The preview summary's words for `n` objects held back by `note` (sendBlock's): "2 already stories". */
export function blockedSummary(note: string, n: number): string {
  const b = Object.values(BLOCKS).find((x) => x.note === note);
  return `${n} ${b ? (n === 1 ? b.one : b.many) : note.toLowerCase()}`;
}

/** A target that keeps where it came from. */
interface Sent {
  id: string;
  sourceRef?: HandoffRef;
}

/** The workspace slices a board's sends land in: a structural Workspace. */
export interface CanvasSendTargets {
  stories?: readonly Sent[];
  impediments?: readonly Sent[];
  risks?: readonly Sent[];
  decisions?: readonly Sent[];
  retroBoards?: readonly { cards: readonly Sent[] }[];
}

/** Where a board's objects went, by object id: one link per target. */
export type CanvasSentLinks = ReadonlyMap<string, readonly HandoffLink[]>;

/**
 * Every send from `boardId` that still has its target, by object. A retro
 * card is a retro action (Send to… sends no topics), counted once: an
 * archived retro keeps its cards' ids, so one card can be on two boards.
 */
export function canvasSentLinks(ws: CanvasSendTargets, boardId: string): CanvasSentLinks {
  const out = new Map<string, HandoffLink[]>();
  const add = (route: CanvasSendRouteId, item: Sent) => {
    const ref = item.sourceRef;
    if (!ref || ref.tool !== CANVAS_HANDOFF_TOOL || ref.doc !== boardId) return;
    const links = out.get(ref.id) ?? [];
    if (links.some((l) => l.route === route && l.targetId === item.id)) return;
    // `at` isn't kept on the target; nothing reads it for a liveness check.
    links.push({ route, targetId: item.id, at: "" });
    out.set(ref.id, links);
  };
  for (const s of ws.stories ?? []) add("backlog-story", s);
  for (const i of ws.impediments ?? []) add("impediment", i);
  for (const r of ws.risks ?? []) add("risk", r);
  for (const d of ws.decisions ?? []) add("decision", d);
  for (const b of ws.retroBoards ?? []) for (const c of b.cards) add("retro-action", c);
  return out;
}

/** The badge an object sent on shows: "→ Backlog", "→ Backlog · Risk", "→ Retro action · Backlog +1". */
export function sentBadgeLabel(links: readonly HandoffLink[] | undefined): string | null {
  const names = CANVAS_SEND_ROUTES.filter((r) => links?.some((l) => l.route === r.id)).map(
    (r) => r.badge
  );
  if (names.length === 0) return null;
  const shown = names.slice(0, 2).join(" · ");
  return `→ ${shown}${names.length > 2 ? ` +${names.length - 2}` : ""}`;
}

/** The badges for a board, by object id. */
export function sentBadges(links: CanvasSentLinks): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  links.forEach((l, id) => {
    const label = sentBadgeLabel(l);
    if (label) out.set(id, label);
  });
  return out;
}

/** The toast's words for `n` sent on `route`; one keeps the route's own ("Added to the backlog"). */
export function sendDoneLabel(route: CanvasSendRouteId, n: number): string | undefined {
  if (n <= 1) return undefined;
  switch (route) {
    case "retro-action":
      return `Added ${n} retro actions`;
    case "backlog-story":
      return `Added ${n} stories to the backlog`;
    case "impediment":
      return `Raised ${n} impediments`;
    case "decision":
      return `Added ${n} decisions to the Decision Log`;
    case "risk":
      return `Added ${n} risks to the Risk Register`;
  }
}

/** What the activity feed says of a send: "Sent 3 to the backlog". */
export function sendActivityLabel(route: CanvasSendRouteId, n: number): string {
  const what = n === 1 ? "1 item" : `${n} items`;
  switch (route) {
    case "retro-action":
      return `Sent ${what} to Retro Actions`;
    case "backlog-story":
      return `Sent ${what} to the backlog`;
    case "impediment":
      return `Raised ${what} as impediments`;
    case "decision":
      return `Sent ${what} to the Decision Log`;
    case "risk":
      return `Sent ${what} to the Risk Register`;
  }
}

/**
 * The route an AI-extracted action's suggested tool (lib/whiteboard/
 * ai-actions' extractActionItemsPrompt) maps to. One the board can't send
 * to (OKRs) or none: a retro action, what an action item is.
 */
export function aiTargetRoute(targetTool: string | undefined): CanvasSendRouteId {
  switch (targetTool) {
    case "backlog":
      return "backlog-story";
    case "risk-register":
      return "risk";
    case "decision-log":
      return "decision";
    case "impediments":
      return "impediment";
    default:
      return "retro-action";
  }
}

/** The route most of `targets` suggest; ties go to the one listed first. */
export function mostSuggestedRoute(targets: readonly (string | undefined)[]): CanvasSendRouteId {
  const counts = new Map<CanvasSendRouteId, number>();
  for (const t of targets) {
    const r = aiTargetRoute(t);
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  let best: CanvasSendRouteId = "retro-action";
  let most = 0;
  for (const r of CANVAS_SEND_ROUTES) {
    const n = counts.get(r.id) ?? 0;
    if (n > most) {
      best = r.id;
      most = n;
    }
  }
  return best;
}
