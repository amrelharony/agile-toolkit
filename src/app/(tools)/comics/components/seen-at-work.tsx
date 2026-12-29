"use client";

import { useEffect, useRef, useState } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { Button } from "@/components/ui/button";
import { EVENT_SCENES } from "@/components/agent/mascot/engine/scenes";
import { playEventScene, storyFeedbackKey, useVisitOnce } from "@/lib/agent/mascot/event-scenes";
import { SEEN_OPTIONS, SHOW_SHARES_AT } from "@/lib/comics/taps";
import { markSeen, seenFor } from "@/lib/comics/reading";
import { readTaps, sendTap, type TapResult } from "@/lib/comics/taps-client";
import { NOT_SEEN, SEEN_IT } from "@/lib/ink/drawings/options/comics-story";
import { useCounting } from "./use-counting";

const SIZE = SEEN_OPTIONS.length;

/** A picture an answer, in the order of SEEN_OPTIONS. */
const SEEN_ART = [SEEN_IT, NOT_SEEN] as const;

/** Readers drawn beside the share: one for each tenth of them. */
const HEADS = 10;

/** The heads filled for a share: never none while somebody has, nor all while somebody hasn't. */
function headsFor(share: number): number {
  if (share <= 0) return 0;
  if (share >= 100) return HEADS;
  return Math.min(HEADS - 1, Math.max(1, Math.round((share * HEADS) / 100)));
}

/**
 * "Seen this at work?": one tap, then how many readers have. Counted once per
 * device (the reading record) and anonymously (/api/comics/taps). The answer
 * area is a live region that's always in the page, so the result is announced
 * when it arrives, and focus moves to it because the buttons pressed are gone.
 * The signed-in owner's answer is never counted, only shown.
 */
export function SeenAtWork({ ep }: { ep: number }) {
  const counting = useCounting();
  const [answer, setAnswer] = useState<number | null>(null);
  const [result, setResult] = useState<TapResult | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const moved = useRef(false);
  // Shared with the love: the story's first feedback of the visit.
  const feedbackOnce = useVisitOnce(storyFeedbackKey(ep));

  useEffect(() => {
    const before = seenFor(ep);
    if (before === null || before >= SIZE) return;
    setAnswer(before);
    let live = true;
    void readTaps(ep, "seen", SIZE).then((r) => {
      if (live) setResult(r);
    });
    return () => {
      live = false;
    };
  }, [ep]);

  useEffect(() => {
    if (answer === null || !moved.current) return;
    moved.current = false;
    status.current?.focus();
  }, [answer]);

  const tap = (choice: number) => {
    if (answer !== null) return;
    moved.current = true;
    const first = seenFor(ep) === null;
    setAnswer(choice);
    // The reader's first answer, kept on this device: Amr folds his card and holds
    // it at the slot (x017.card), never claiming it was sent. Once a visit, with the love.
    if (markSeen(ep, choice)) feedbackOnce(() => playEventScene(EVENT_SCENES.feedback));
    void (first && counting ? sendTap(ep, "seen", choice, SIZE) : readTaps(ep, "seen", SIZE)).then(
      setResult
    );
  };

  const total = result ? result.counts[0] + result.counts[1] : 0;
  const message =
    answer === null
      ? ""
      : result?.shares
        ? `Thanks. ${result.shares[0]}% of readers have seen this at work.`
        : result
          ? `Thanks. The share shows once ${SHOW_SHARES_AT} readers have answered${
              total > 0 ? ` (${total} so far)` : ""
            }.`
          : "Thanks.";

  return (
    <section aria-labelledby={`seen-${ep}`} className="space-y-2">
      <h2 id={`seen-${ep}`} className="font-display font-semibold text-text">
        Seen this at work?
      </h2>
      {/* One row whether it holds the buttons or the answer, so a returning
          reader's answer arriving after mount barely moves the page. */}
      <div className="flex min-h-[4.5rem] flex-wrap content-start items-center gap-2 sm:min-h-12 print:min-h-0">
        {answer === null
          ? SEEN_OPTIONS.map((label, i) => (
              <Button
                key={label}
                type="button"
                size="sm"
                variant="outline"
                className="h-12 min-h-12 pl-2 pointer-coarse:min-h-12 md-fine:h-12 [&_svg]:size-9"
                onClick={() => tap(i)}
              >
                <InkArt drawing={SEEN_ART[i]} still />
                {label}
              </Button>
            ))
          : null}
        {/* Empty outlines until enough readers have answered to show a share. */}
        {result ? (
          <Tally
            shape="head"
            tone="accent"
            count={result.shares ? headsFor(result.shares[0]) : 0}
            of={HEADS}
            className="flex-nowrap"
          />
        ) : null}
        <p
          ref={status}
          role="status"
          tabIndex={-1}
          // Visually hidden while empty, never display:none: a region that
          // isn't in the accessibility tree announces nothing when filled.
          className={answer === null ? "sr-only" : "text-sub focus:outline-none"}
        >
          {message}
        </p>
      </div>
    </section>
  );
}
