import { isExampleId } from "@/components/tool-frame/example-data";
import {
  findLink,
  getHandoffRoute,
  liveLink,
  withLink,
  withoutLink,
} from "@/lib/handoffs/registry";
import { buildBacklogStory } from "@/lib/handoffs/targets/backlog-story";
import type { HandoffSource } from "@/lib/handoffs/types";
import type {
  HandoffLink,
  HandoffSentSnapshot,
  Story,
  StoryMapCard,
  StoryMapSlice,
  StoryMapStep,
  StoryStatus,
} from "@/lib/stores/workspace-types";
import { estimatePoints, sliceCards } from "./estimate";
import { STORY_MAP_ID } from "@/lib/stores/workspace-types";

/** The story map's one document id. MUST match SM_ID in story-mapper-client.tsx. */
export const SM_ID = STORY_MAP_ID;

const ROUTE = "backlog-story" as const;

/** Whether the card is in the backlog: sent there, and that story still exists. */
export function inBacklog(card: StoryMapCard): boolean {
  return Boolean(liveLink(card.sentTo, ROUTE));
}

/** What a card hands the backlog: its title, and its estimate when it's in points. */
export function backlogSource(card: StoryMapCard): HandoffSource {
  return {
    title: card.title,
    description: card.description || undefined,
    points: estimatePoints(card.estimate),
    sourceRef: { tool: "story-mapper", id: card.id, doc: SM_ID },
  };
}

/**
 * What a send hands the backlog, as the card's link keeps it: the title and
 * the points the story gets (absent when the card has none to give: no
 * estimate, a custom one, or 0, which a backlog story never takes). The
 * card is "changed since sent" once it no longer matches.
 */
export function sentSnapshot(card: StoryMapCard): HandoffSentSnapshot {
  const { points } = buildBacklogStory(backlogSource(card), "");
  return points === undefined ? { title: card.title } : { title: card.title, points };
}

function sameSnapshot(a: HandoffSentSnapshot, b: HandoffSentSnapshot): boolean {
  return a.title === b.title && a.points === b.points;
}

/**
 * The card's backlog link when the card's title or points have changed
 * since its story took them (`sent`), so the story no longer says what the
 * card says, and the user hasn't already chosen on the card as it is now
 * (`seen`: Keep separate, or an Update story that kept a field). A link
 * kept from before snapshots were stored (no `sent`) never counts: what went
 * is unknown.
 */
export function changedSinceSent(card: StoryMapCard): HandoffLink | undefined {
  const link = liveLink(card.sentTo, ROUTE);
  if (!link?.sent) return undefined;
  const now = sentSnapshot(card);
  if (sameSnapshot(now, link.sent)) return undefined;
  return link.seen && sameSnapshot(now, link.seen) ? undefined : link;
}

/** What a backlog link notes: what its story took (`sent`), and what the user last chose on (`seen`). */
export interface SentNote {
  sent?: HandoffSentSnapshot;
  seen?: HandoffSentSnapshot;
}

/** `links` with the backlog link to `targetId` noting exactly `note` (a field left out goes). */
export function withSentNote(
  links: readonly HandoffLink[] | undefined,
  targetId: string,
  note: SentNote
): HandoffLink[] {
  return (links ?? []).map((l) => {
    if (l.route !== ROUTE || l.targetId !== targetId) return l;
    const next: HandoffLink = { ...l };
    if (note.sent) next.sent = note.sent;
    else delete next.sent;
    if (note.seen) next.seen = note.seen;
    else delete next.seen;
    return next;
  });
}

/**
 * The note "Update story" leaves on the link: a field the story now holds
 * as the card says it takes the card's value as `sent`; a field the story
 * kept its own value for keeps what it took before, so the "Sent as" line
 * names only what the story got, and a later Update story can still carry
 * the card's value. `seen` is the card now, unless that is all `sent` says.
 */
export function sentNoteAfterUpdate(
  card: StoryMapCard,
  story: Story,
  sent: HandoffSentSnapshot
): SentNote {
  const now = sentSnapshot(card);
  const fresh = buildBacklogStory(backlogSource(card), story.id);
  const title = story.title === fresh.title ? now.title : sent.title;
  const points = story.points === fresh.points ? now.points : sent.points;
  const took: HandoffSentSnapshot = points === undefined ? { title } : { title, points };
  return sameSnapshot(now, took) ? { sent: took } : { sent: took, seen: now };
}

/**
 * The note "Keep separate" leaves on the link: what the story took stays,
 * and the card as it is now is what the user chose on.
 */
export function sentNoteKeptSeparate(card: StoryMapCard, link: HandoffLink): SentNote {
  return { sent: link.sent, seen: sentSnapshot(card) };
}

/** Work on the story has started (as lib/sprints/story-status reads it): its points stay. */
const STARTED: ReadonlySet<StoryStatus> = new Set<StoryStatus>(["in_progress", "review", "done"]);

export interface SentStoryUpdate {
  /** The story with what it takes from the card (possibly nothing). */
  story: Story;
  /** Which of the story's fields the update wrote. */
  wrote: { title: boolean; points: boolean };
  /**
   * The story keeps its own title, though the card's changed since the
   * send: the story was renamed since too ("changed").
   */
  titleKept?: "changed";
  /**
   * Why the story keeps its own points, though the card's changed since the
   * send: its work has started ("started"), it was re-estimated since too
   * ("changed"), or the card has no points to give ("unsized").
   */
  pointsKept?: "started" | "changed" | "unsized";
}

/**
 * What "Update story" writes for a card whose story has drifted: only what
 * changed on the card since `sent` (what the story took from it, never
 * what the user kept separate), read as a send reads it. A title edit
 * leaves the story's points alone, and a points edit its title. A field the
 * story changed since the send too (a rename in the backlog, a Planning
 * Poker re-estimate) keeps the story's value, never silently replaced. A
 * story already in progress, in review or done keeps its points (the sprint
 * counted on them); so does any story when the card has no points to give.
 */
export function storyUpdateFromCard(
  card: StoryMapCard,
  story: Story,
  sent: HandoffSentSnapshot
): SentStoryUpdate {
  const source = backlogSource(card);
  const fresh = buildBacklogStory(source, story.id);
  // What the send gave the story, read the same way.
  const was = buildBacklogStory({ ...source, title: sent.title, points: sent.points }, story.id);
  const out: SentStoryUpdate = { story: { ...story }, wrote: { title: false, points: false } };
  if (fresh.title !== was.title && fresh.title !== story.title) {
    if (story.title !== was.title) out.titleKept = "changed";
    else {
      out.story.title = fresh.title;
      out.wrote.title = true;
    }
  }
  if (fresh.points !== was.points && fresh.points !== story.points) {
    if (STARTED.has(story.status)) out.pointsKept = "started";
    else if (story.points !== was.points) out.pointsKept = "changed";
    else if (fresh.points === undefined) out.pointsKept = "unsized";
    else {
      out.story.points = fresh.points;
      out.wrote.points = true;
    }
  }
  return out;
}

/**
 * The cards "Send to backlog" would add for a slice: under today's steps,
 * titled, not yet in the backlog, and the user's own. Example cards stay
 * on the map, so loading the example never writes stories into the real
 * backlog.
 */
export function cardsToSend(slice: StoryMapSlice, steps: readonly StoryMapStep[]): StoryMapCard[] {
  return sliceCards(slice, steps).filter(
    (c) => !isExampleId(c.id) && c.title.trim() !== "" && !inBacklog(c)
  );
}

/** One card's send: the new link, and the dead link it replaced (back on Undo). */
export interface SentCard {
  link: HandoffLink;
  previous?: HandoffLink;
}

/**
 * Create a backlog story for each card and return the links to record,
 * keyed by card id. Callers wrap this in one `undoable()` and pass the
 * result to `unsendCards` for the Undo, so a whole slice comes back as one
 * step instead of one toast per card.
 */
export function sendCards(cards: readonly StoryMapCard[], at: string): Map<string, SentCard> {
  const route = getHandoffRoute(ROUTE);
  const sent = new Map<string, SentCard>();
  for (const card of cards) {
    sent.set(card.id, {
      link: {
        route: ROUTE,
        targetId: route.send(backlogSource(card)),
        at,
        sent: sentSnapshot(card),
      },
      previous: findLink(card.sentTo, ROUTE),
    });
  }
  return sent;
}

/** Undo `sendCards`: remove the stories it made. */
export function unsendCards(sent: ReadonlyMap<string, SentCard>): void {
  const route = getHandoffRoute(ROUTE);
  sent.forEach(({ link }) => route.remove(link.targetId));
}

/**
 * The link `after` holds that `before` didn't, when its target exists: what
 * a send just made. An Undo adds none (it takes its link away, and a link it
 * puts back is a dead one).
 */
export function addedLink(
  before: readonly HandoffLink[] | undefined,
  after: readonly HandoffLink[]
): HandoffLink | undefined {
  return after.find(
    (l) =>
      !(before ?? []).some((b) => b.route === l.route && b.targetId === l.targetId) &&
      liveLink(after, l.route)?.targetId === l.targetId
  );
}

/**
 * `links` as a write leaves them, with a backlog link that write added
 * noting what `card` held (a send from the card's menu, which records a
 * plain link).
 */
export function withNewSendNoted(
  card: StoryMapCard,
  added: HandoffLink | undefined,
  links: HandoffLink[]
): HandoffLink[] {
  if (added?.route !== ROUTE || added.sent) return links;
  return withSentNote(links, added.targetId, { sent: sentSnapshot(card) });
}

/** A card's links with the send recorded. */
export function linksAfterSend(card: StoryMapCard, s: SentCard): HandoffLink[] {
  return withLink(card.sentTo, s.link);
}

/** A card's links with the send taken back (and any link it replaced restored). */
export function linksAfterUnsend(card: StoryMapCard, s: SentCard): HandoffLink[] {
  const rest = withoutLink(card.sentTo, s.link);
  return s.previous && !findLink(rest, ROUTE) ? [...rest, s.previous] : rest;
}
