"use client";

/**
 * "Run a feedback room": an Audience Wall room for the review's
 * stakeholders, one demo item per round (or the whole increment). They post
 * from their phones, without names. Nothing reaches the Feedback tab until
 * the host presses Save round, and then only after picking what kind of
 * feedback the round's posts are (no default, as for a typed item); each
 * post becomes a feedback item from "Feedback room", most upvoted first,
 * and the kit's Undo takes that save back out. A round saved again, after
 * it took more posts, files only the posts it hasn't filed yet.
 *
 * Sprint Review hosts no room of its own: this is the Audience Wall's room
 * kind and channel (`tool="audience-wall"`), loaded only when asked for.
 * While it's live it registers with Amr's live-wall registry, as the
 * Audience Wall page does, so his room verbs reach it (counts only).
 */

import { useEffect, useId, useRef, useState } from "react";
import { WallRoomHost } from "@/components/collab/wall-room/wall-room-host";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { registerLiveWall } from "@/lib/audience-wall/live";
import { SPRINT_REVIEW_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { WallRoundResult } from "@/lib/realtime/wall-room/protocol";
import type { WallRoom } from "@/lib/realtime/wall-room/use-wall-room";
import { CATEGORY_LABELS, FEEDBACK_CATEGORIES } from "../constants";
import { shortName } from "../doc";
import type { FeedbackCategory, FeedbackItem, ReviewSource } from "../types";
import { FEEDBACK_MAX } from "./feedback-form";

/** Who the imported feedback is from: the room, never a person. */
export const FEEDBACK_ROOM_STAKEHOLDER = "Feedback room";

/** The room's kind of wall, as Amr's room_status reports it. */
export const FEEDBACK_ROOM_KIND = "sprint-review-feedback";

/** The whole increment's prompt, and one per demo item with a name. */
export function feedbackRoomPrompts(features: readonly { name: string }[]): string[] {
  const items = features
    .map((f) => f.name.trim())
    .filter(Boolean)
    .map((name) => `What do you think of “${shortName(name, 80)}”?`);
  return Array.from(new Set(["What do you think of what we showed today?", ...items]));
}

/** A room post as feedback: its text, and the duplicates merged into it. */
export function feedbackFromPost(p: WallRoundResult["posts"][number]): string {
  const also = p.merged.length > 0 ? ` (also: ${p.merged.join("; ")})` : "";
  const text = `${p.text}${also}`;
  return text.length > FEEDBACK_MAX ? `${text.slice(0, FEEDBACK_MAX - 1).trimEnd()}…` : text;
}

/** The round's posts as feedback items of `category`, most upvoted first. */
export function feedbackFromRound(
  result: WallRoundResult,
  category: FeedbackCategory,
  newId: () => string = () => crypto.randomUUID()
): FeedbackItem[] {
  return result.posts.map((p) => ({
    id: newId(),
    stakeholder: FEEDBACK_ROOM_STAKEHOLDER,
    feedback: feedbackFromPost(p),
    category,
  }));
}

export function FeedbackRoom({
  source,
  crypto: cryptoImpl,
}: {
  source: ReviewSource;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}) {
  const { doc, writer } = source;
  const { log } = useHistoryLogger("sprint-review");
  const announce = useAnnounce();
  const [category, setCategory] = useState<FeedbackCategory | "">("");
  const [problem, setProblem] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const kindId = useId();
  // The posts this round has filed, by their feedback text: a round saved
  // again (it took more posts since) files only the ones not filed yet.
  const filed = useRef<{ round: string | null; texts: Set<string> }>({
    round: null,
    texts: new Set(),
  });

  const save = (result: WallRoundResult) => {
    if (filed.current.round !== result.roundId) {
      filed.current = { round: result.roundId, texts: new Set() };
    }
    const done = filed.current.texts;
    const posts = result.posts.filter((p) => !done.has(feedbackFromPost(p)));
    if (posts.length === 0) {
      // Saved before, and nothing new since: there is nothing to file or lose.
      setProblem(null);
      announce("Every post from this round is in the feedback already.");
      return;
    }
    if (!category) {
      setProblem("Pick what kind of feedback these posts are, then save the round.");
      document.getElementById(kindId)?.focus();
      return false;
    }
    const items = feedbackFromRound({ ...result, posts }, category);
    if (items.length === 0) return false;
    const ids = new Set(items.map((i) => i.id));
    const texts = new Set(items.map((i) => i.feedback));
    texts.forEach((t) => done.add(t));
    writer.update((d) => ({ ...d, feedbackItems: [...d.feedbackItems, ...items] }));
    log(SPRINT_REVIEW_ACTIONS.FEEDBACK_ADDED, { category, count: items.length, from: "room" });
    setProblem(null);
    // Each round is filed on purpose: the next one asks again.
    setCategory("");
    announce(
      `Added ${items.length} ${CATEGORY_LABELS[category].toLowerCase()} ${
        items.length === 1 ? "item" : "items"
      } from the room to the feedback.`
    );
    return () => {
      writer.update((d) => ({
        ...d,
        feedbackItems: d.feedbackItems.filter((f) => !ids.has(f.id)),
      }));
      texts.forEach((t) => done.delete(t));
    };
  };

  return (
    <div className="space-y-3">
      <WallRoomHost
        tool="audience-wall"
        toolName="Audience Wall"
        startLabel="Open the feedback room"
        description="Stakeholders post feedback from their phones, without names. Ask about one demo item per round. Nothing reaches the Feedback tab until you press Save round."
        defaultPrompt={feedbackRoomPrompts(doc.features)[0]}
        promptSuggestions={feedbackRoomPrompts(doc.features)}
        defaultMode="hidden"
        crypto={cryptoImpl}
        onSave={save}
      >
        {(room, { unsaved }) => (
          <LiveRoom room={room} unsaved={unsaved} onStart={() => setStarted(true)} />
        )}
      </WallRoomHost>
      {started && (
        // Outside the room's panel, so it stays for a Save round after the room ends.
        <div className="space-y-1">
          <label htmlFor={kindId} className="text-sm font-medium text-text">
            File each round&apos;s posts as
          </label>
          <select
            id={kindId}
            className="block min-h-11 w-full max-w-xs rounded-md border border-border bg-background px-2 text-sm text-text"
            value={category}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${kindId}-problem` : `${kindId}-hint`}
            onChange={(e) => {
              setCategory(e.target.value as FeedbackCategory | "");
              setProblem(null);
            }}
          >
            <option value="">Pick a kind</option>
            {FEEDBACK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          {problem ? (
            <p id={`${kindId}-problem`} role="alert" className="text-sm text-danger">
              {problem}
            </p>
          ) : (
            <p id={`${kindId}-hint`} className="text-xs text-sub">
              Ask for one kind per round (what landed well, concerns, or suggestions), then pick it
              here before Save round.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Mounted only while the room is live (the kit's controls mount only then):
 * tells the panel it started, and registers the room for Amr.
 */
function LiveRoom({
  room,
  unsaved,
  onStart,
}: {
  room: WallRoom;
  unsaved: boolean;
  onStart: () => void;
}) {
  const startRef = useRef(onStart);
  startRef.current = onStart;
  const roomRef = useRef(room);
  roomRef.current = room;
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;

  useEffect(() => startRef.current(), []);

  // Amr's room verbs reach this room through the registry: counts only.
  useEffect(
    () =>
      registerLiveWall({
        status: () => {
          const r = roomRef.current;
          return {
            prompt: r.round?.prompt ?? null,
            open: r.round?.open ?? false,
            mode: r.round?.mode ?? "hidden",
            posts: r.round?.count ?? 0,
            shown: Boolean(r.round && r.round.posts !== null),
            hands: r.hands.length,
            people: r.members.length,
            scoring: r.round?.scoring ?? null,
            kind: FEEDBACK_ROOM_KIND,
            unsaved: unsavedRef.current,
          };
        },
        openRound: (prompt, mode) => roomRef.current.openRound(prompt, mode),
        setOpen: (open) => roomRef.current.setOpen(open),
        reveal: () => roomRef.current.reveal(),
        lowerAllHands: () => roomRef.current.lowerAllHands(),
      }),
    []
  );

  return null;
}
