"use client";

/**
 * Reverse-chrono kudos feed.
 *
 * Renders the most-recent N kudos with a celebratory pop-in animation
 * on entry. New kudos that arrive via realtime (parent calls
 * `upsertKudos` → store update → re-render) get the same entry
 * animation thanks to framer-motion's `AnimatePresence` keyed by id.
 *
 * Accessibility: the wall is declared `role="feed"` with `aria-live`
 * polite — when a peer broadcast lands a new card the screen reader
 * announces it via the card's `aria-label`. The empty state uses
 * `role="status"` so the "No kudos yet" message is announced too.
 *
 * Motion: respects `prefers-reduced-motion`. Reduced-motion users
 * still see kudos appear, just without the layout shuffle and pop-in.
 *
 * Phase 5 layered TWO grouping behaviours on top:
 *   - Dedup clusters: rows sharing an `llmDedupGroup` are folded into
 *     one card (the most recent) with a `+{N}` badge that expands the
 *     stack inline. Phase 3's LLM is what stamps that group; without
 *     it every row stands alone.
 *   - Reply chains: replies (rows with `replyTo` set) are pulled out
 *     of the top-level feed and rendered indented beneath their
 *     parent. Depth-1 cap matches the Phase 5 plan.
 *
 * The wall also wires reactions + reply composers via the props the
 * parent passes (owner client wires both; guest client may opt out of
 * either). When NO handlers are provided the card renders identically
 * to its pre-redesign form.
 */

import { useMemo, useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronRight } from "lucide-react";
import { AmrStill } from "@/components/shared/amr-still";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import type { Kudos } from "@/lib/stores/workspace-types";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { KudosCard } from "./kudos-card";
import { KudosThreadReply } from "./kudos-thread-reply";
import { Pinned } from "./pinned";
import { cardName, designFor } from "@/lib/kudos/card-designs";
import { useKudosThread } from "../use-kudos-thread";

interface Props {
  kudos: Kudos[];
  /** Highlights cards whose `toProfileId` matches this id — used by
   *  the guest view to draw attention to kudos addressed to them. */
  highlightToProfileId?: string;
  /** Max entries to render. Defaults to 50 — past that we'd want
   *  pagination but the cap on the store is 500 anyway. */
  limit?: number;
  /** Local viewer profile id (passed to the card for "you reacted"
   *  styling on the reactions strip). */
  viewerProfileId?: string;
  /** Wires the reactions affordance. When absent, the strip falls
   *  back to read-only — existing reactions render but the "+"
   *  picker + click-to-toggle are hidden. */
  onAddReaction?: (kudosId: string, emoji: string) => void;
  /** Wires the reply composer. When absent, the chevron is hidden. */
  onSendReply?: (reply: Kudos) => Promise<void> | void;
  /** Sender display name for the reply composer. */
  replyFromName?: string;
  /** Sender squad profile id for the reply composer (guest mode). */
  replyFromProfileId?: string;
  /**
   * Controls under a top-level card (the owner's "Add to retro"). Not
   * rendered for replies: a reply thanks the sender, it isn't recognition.
   */
  cardActions?: (kudos: Kudos) => ReactNode;
}

interface FeedEntry {
  parent: Kudos;
  /** Other kudos folded into the same dedup cluster (most recent first). */
  clusterSiblings: Kudos[];
  /** Replies (depth-1) to any card of the cluster, in send-time order. */
  replies: Kudos[];
}

/**
 * Build the feed shape: one entry per top-level (non-reply) kudos,
 * cluster-folded by llmDedupGroup, plus its replies. Replies that
 * dangle (`replyTo` set to a missing parent) are surfaced as top-level
 * cards rather than dropped — graceful degrade if the parent was
 * deleted out from under them.
 */
function buildFeed(kudos: Kudos[]): FeedEntry[] {
  // Bucket replies by parent id; everything else is a candidate top-level.
  const repliesByParent = new Map<string, Kudos[]>();
  const tops: Kudos[] = [];
  for (const k of kudos) {
    if (k.replyTo) {
      const arr = repliesByParent.get(k.replyTo) ?? [];
      arr.push(k);
      repliesByParent.set(k.replyTo, arr);
    } else {
      tops.push(k);
    }
  }
  const topIds = new Set(tops.map((t) => t.id));
  // Orphaned replies (parent removed) graduate to top-level.
  repliesByParent.forEach((arr, parentId) => {
    if (!topIds.has(parentId)) {
      for (const orphan of arr) tops.push(orphan);
    }
  });

  // Dedup-cluster fold. A repeat's llmDedupGroup is the id of the first card
  // it repeats, which has no group itself, so a row without one is keyed by
  // its own id. The most-recent row in the group is the visible parent, the
  // rest become clusterSiblings.
  const byCluster = new Map<string, Kudos[]>();
  for (const t of tops) {
    const key = t.llmDedupGroup ?? t.id;
    const arr = byCluster.get(key) ?? [];
    arr.push(t);
    byCluster.set(key, arr);
  }
  // tops is already in workspace-store order (oldest→newest). Iterate
  // by insertion order of the FIRST member of each cluster but build
  // the entry from the newest row (clusters fold visibly to "latest").
  const seenKeys = new Set<string>();
  const entries: FeedEntry[] = [];
  for (const t of tops) {
    const key = t.llmDedupGroup ?? t.id;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const cluster = byCluster.get(key) ?? [t];
    const sorted = cluster.slice().sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
    const parent = sorted[sorted.length - 1];
    const siblings = sorted.slice(0, -1).reverse(); // newest-first under parent
    // Every card's replies, so an answer to one now folded away still shows.
    const replies = cluster
      .flatMap((k) => repliesByParent.get(k.id) ?? [])
      .sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
    entries.push({ parent, clusterSiblings: siblings, replies });
  }
  return entries;
}

/** Two cards side by side where the wall itself is wide enough, never by the window. */
const WALL = "grid grid-cols-1 items-start gap-5 pt-2 @2xl:grid-cols-2 @2xl:gap-x-6";

export function KudosWall({
  kudos,
  highlightToProfileId,
  limit = 50,
  viewerProfileId,
  onAddReaction,
  onSendReply,
  replyFromName,
  replyFromProfileId,
  cardActions,
}: Props) {
  const reducedMotion = usePrefersReducedMotion();
  const thread = useKudosThread();

  // Reverse-chrono — newest first. We feed-build BEFORE slicing so
  // dedup clusters aren't accidentally split across the limit window;
  // then slice the top-level entries.
  const ordered = useMemo<FeedEntry[]>(() => {
    const entries = buildFeed(kudos);
    // Most-recent parent first.
    entries.sort((a, b) => Date.parse(b.parent.sentAt) - Date.parse(a.parent.sentAt));
    return entries.slice(0, limit);
  }, [kudos, limit]);

  if (kudos.length === 0) {
    // The guest kudos page puts this straight on the page paper, grained in
    // Comic and Night: a flat bg-bg under the see-through box keeps the grain
    // out from behind its words.
    return (
      <div className="rounded-lg bg-bg">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-surface/40 px-6 py-12 text-center"
        >
          <AmrStill picture={AMR_WELL_PLAYED} decorative />
          <p className="text-sm text-text">No kudos yet</p>
          <p className="text-xs text-sub max-w-sm">
            Send the first one with the form on the left. Kudos appear here for everyone in the
            session.
          </p>
        </div>
      </div>
    );
  }

  // Reduced-motion path: skip framer-motion entirely. The user still
  // sees new entries; they just don't pop or shuffle. Avoids the
  // `layout` cascade that would force 50 cards to animate to their
  // new positions on every realtime insert.
  if (reducedMotion) {
    return (
      <div className="@container">
        <div role="feed" aria-busy={false} className={WALL}>
          {ordered.map((entry) => (
            <WallEntry
              key={entry.parent.id}
              entry={entry}
              highlightToProfileId={highlightToProfileId}
              viewerProfileId={viewerProfileId}
              onAddReaction={onAddReaction}
              onSendReply={onSendReply}
              replyFromName={replyFromName}
              replyFromProfileId={replyFromProfileId}
              isReplyOpen={thread.isExpanded(entry.parent.id)}
              onToggleReply={thread.toggleExpand}
              cardActions={cardActions}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="@container">
      <div role="feed" aria-busy={false} className={WALL}>
        <AnimatePresence initial={false}>
          {ordered.map((entry) => (
            <motion.div
              key={entry.parent.id}
              layout
              initial={{ opacity: 0, scale: 0.92, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 240, damping: 22 }}
            >
              <WallEntry
                entry={entry}
                highlightToProfileId={highlightToProfileId}
                viewerProfileId={viewerProfileId}
                onAddReaction={onAddReaction}
                onSendReply={onSendReply}
                replyFromName={replyFromName}
                replyFromProfileId={replyFromProfileId}
                isReplyOpen={thread.isExpanded(entry.parent.id)}
                onToggleReply={thread.toggleExpand}
                cardActions={cardActions}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

interface WallEntryProps {
  entry: FeedEntry;
  highlightToProfileId?: string;
  viewerProfileId?: string;
  onAddReaction?: (kudosId: string, emoji: string) => void;
  onSendReply?: (reply: Kudos) => Promise<void> | void;
  replyFromName?: string;
  replyFromProfileId?: string;
  isReplyOpen: boolean;
  onToggleReply: (id: string) => void;
  cardActions?: (kudos: Kudos) => ReactNode;
}

function WallEntry({
  entry,
  highlightToProfileId,
  viewerProfileId,
  onAddReaction: onReact,
  onSendReply: onReply,
  replyFromName,
  replyFromProfileId,
  isReplyOpen,
  onToggleReply,
  cardActions,
}: WallEntryProps) {
  const [stackOpen, setStackOpen] = useState(false);
  const { parent, clusterSiblings, replies } = entry;
  // An example card (Kudos' "Load an example") takes no reactions or
  // replies: those go to the server and the room, and the example doesn't.
  const example = isExampleId(parent.id);
  const onAddReaction = example ? undefined : onReact;
  const onSendReply = example ? undefined : onReply;
  const highlighted =
    highlightToProfileId !== undefined && parent.toProfileId === highlightToProfileId;

  // Replies are pre-built to inherit the parent's onSend → just rebuild
  // for each because closure captures parent. Reply chevron is wired to
  // the wall-level thread state so toggling the same id collapses.
  return (
    <article
      aria-label={kudosAriaLabel(parent)}
      className={highlighted ? "rounded-xl ring-2 ring-accent/60 ring-offset-2 ring-offset-bg" : ""}
    >
      <Pinned id={parent.id} level={highlighted} under={stackOpen ? 0 : clusterSiblings.length}>
        <KudosCard
          kudos={parent}
          compact
          viewerProfileId={viewerProfileId}
          onAddReaction={onAddReaction}
          onToggleReply={onSendReply ? onToggleReply : undefined}
          isReplyOpen={isReplyOpen}
        />
      </Pinned>
      {/* A pile keeps its room when it is opened, so the button stays under the finger. */}
      {cardActions && (
        <div className={clusterSiblings.length > 0 ? "mt-5" : "mt-2.5"}>{cardActions(parent)}</div>
      )}
      {clusterSiblings.length > 0 && (
        <button
          type="button"
          onClick={() => setStackOpen((v) => !v)}
          aria-expanded={stackOpen}
          className={cn(
            "min-touch-coarse ml-2 inline-flex items-center gap-1 rounded-md border border-border bg-surface-deep/60 px-2 py-0.5 text-xs text-sub hover:text-text",
            cardActions ? "mt-1.5" : "mt-5"
          )}
        >
          {stackOpen ? (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
          )}
          <span>
            {stackOpen ? "Hide" : "Show"} +{clusterSiblings.length} similar
          </span>
        </button>
      )}
      {stackOpen && clusterSiblings.length > 0 && (
        <div className="ml-2 sm:ml-4 mt-2 flex flex-col gap-2">
          {clusterSiblings.map((sib) => (
            <article key={sib.id} aria-label={kudosAriaLabel(sib)}>
              <KudosCard
                kudos={sib}
                compact
                viewerProfileId={viewerProfileId}
                onAddReaction={onAddReaction}
              />
            </article>
          ))}
        </div>
      )}
      {isReplyOpen && onSendReply && (
        <KudosThreadReply
          parent={parent}
          fromName={replyFromName ?? "Me"}
          fromProfileId={replyFromProfileId}
          onSend={onSendReply}
          onSent={() => onToggleReply(parent.id)}
        />
      )}
      {replies.length > 0 && (
        <div className="ml-3 mt-4 flex flex-col gap-3 pl-4 sm:ml-5 sm:pl-6">
          {replies.map((r, i) => (
            <article key={r.id} aria-label={kudosAriaLabel(r)} className="relative">
              <Twig last={i === replies.length - 1} />
              <KudosCard
                kudos={r}
                compact
                viewerProfileId={viewerProfileId}
                onAddReaction={onAddReaction}
              />
            </article>
          ))}
        </div>
      )}
    </article>
  );
}

/** The line from a card to its reply, as `.ink-tree` draws it: that one wants a list. */
function Twig({ last }: { last: boolean }) {
  return (
    <span aria-hidden="true" className="pointer-events-none">
      <span className="absolute -left-4 -top-4 h-10 w-4 rounded-bl-[0.9rem] border-b-2 border-l-2 border-sub sm:-left-6 sm:w-6" />
      {!last && (
        <span className="absolute -bottom-3 -left-4 top-2 border-l-2 border-sub sm:-left-6" />
      )}
    </span>
  );
}

/**
 * Build a screen-reader-friendly label so an assistive tech user is
 * told "Thank you! kudos from Alice to Bob: thanks for the review" (the
 * card drawn, as designFor draws it) rather than just navigating a wall
 * of unlabeled cards.
 */
function kudosAriaLabel(k: Kudos): string {
  const messageBrief = k.message.length > 120 ? `${k.message.slice(0, 117)}…` : k.message;
  return `${cardName(designFor(k))} kudos from ${k.fromName} to ${k.toName}: ${messageBrief}`;
}
