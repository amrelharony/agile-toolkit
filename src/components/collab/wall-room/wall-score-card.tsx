"use client";

/**
 * A participant's 25/10 scoring: the five posts this tab scores (picked at
 * random once, with a seed only this tab holds; a refresh in the same tab
 * keeps the same five and the scores so far), each with a 1 to 5 scale
 * named after its post. A score can be changed until the host shows the
 * totals. Nobody else sees who gave which score; the room sees only each
 * post's average, later.
 */

import type { Ref } from "react";
import { notePaper } from "@/components/boards/board-art";
import { ScalePicker, type ScaleStep } from "@/components/shared/scale-picker";
import { FLAG_PLANTED } from "@/lib/ink/drawings/options/signs";
import { THUMBS_UP } from "@/lib/ink/drawings/options/stickers";
import { SCORE_BIN, SCORE_DOUBT, SCORE_LOOK } from "@/lib/ink/drawings/options/wall-room";
import { WALL_LIMITS, type WallPost } from "@/lib/realtime/wall-room/protocol";

export interface WallScoreCardProps {
  /** The posts on the wall. */
  posts: readonly WallPost[];
  /** The ids this tab scores (`room.toScore`). */
  toScore: readonly string[];
  /** This tab's scores so far. */
  myScores: ReadonlyMap<string, number>;
  onScore: (postId: string, value: number) => void;
  /** The card's heading, for the room to move focus to when scoring starts. */
  headingRef?: Ref<HTMLHeadingElement>;
}

const short = (text: string, max = 60) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

export const WALL_SCORE_STEPS: readonly ScaleStep[] = [
  { value: 1, name: "Not for us", meaning: "1: leave it", art: SCORE_BIN },
  { value: 2, meaning: "2: a little", art: SCORE_DOUBT },
  { value: 3, meaning: "3: worth a look", art: SCORE_LOOK },
  { value: 4, meaning: "4: strong", art: THUMBS_UP },
  { value: 5, name: "Do it", meaning: "5: the one to do first", art: FLAG_PLANTED },
];

export function WallScoreCard({
  posts,
  toScore,
  myScores,
  onScore,
  headingRef,
}: WallScoreCardProps) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const picked = toScore.map((id) => byId.get(id)).filter((p): p is WallPost => Boolean(p));
  const done = picked.filter((p) => myScores.has(p.id)).length;
  if (toScore.length === 0) {
    return (
      <p className="text-sm text-sub">
        There are no posts for you to score: the others on the wall are yours.
      </p>
    );
  }
  return (
    <section aria-label="Score these posts" className="space-y-3">
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-text outline-none">
        Score these posts
      </h2>
      <p className="text-sm text-sub" aria-live="polite">
        Score each post from 1 to {WALL_LIMITS.maxScore}: {done} of {picked.length} scored. You can
        change a score until the host shows the totals.
      </p>
      {picked.length < toScore.length && (
        <p className="text-xs text-sub">Some of your posts to score left the wall.</p>
      )}
      <ol className="space-y-6 pt-2">
        {picked.map((p, i) => (
          <li key={p.id} className="space-y-3">
            <p
              className="ink-note taped whitespace-pre-wrap break-words px-3 pb-3 pt-4 text-sm text-text"
              style={notePaper("warning")}
            >
              {p.text}
            </p>
            <ScalePicker
              label={`Post ${i + 1} of ${picked.length}`}
              groupLabel={`Post ${i + 1} of ${picked.length}: ${short(p.text)}`}
              steps={WALL_SCORE_STEPS}
              value={myScores.get(p.id) ?? null}
              onValueChange={(v) => onScore(p.id, v)}
              size="sm"
              // Five across on a phone: narrower than a tile is by itself, wider than a finger.
              optionsClassName="grid w-full grid-cols-5 [&>button]:min-w-0 [&>button]:px-1 sm:max-w-md"
            />
          </li>
        ))}
      </ol>
    </section>
  );
}
