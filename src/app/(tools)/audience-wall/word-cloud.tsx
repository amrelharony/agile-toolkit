"use client";

/**
 * The word cloud: the words the posts use most, bigger the more posts use
 * them; a post of one word counts whatever the word. Plain text in a list
 * (a screen reader hears each word and its count), wrapping on a phone; no
 * canvas, no layout tricks. A line under it says how many words it leaves
 * out (used in one post only, or past its cap), so a lone answer isn't gone
 * without a word.
 */

import { draftLine, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { hasWords, wordCloudView, type CloudWord } from "@/lib/audience-wall/words";

const SIZE: Record<CloudWord["weight"], string> = {
  1: "text-sm text-sub",
  2: "text-base text-text",
  3: "text-lg text-text",
  4: "text-xl font-medium text-text",
  5: "text-2xl font-semibold text-accent",
};

/** A brush under the words that lead, in the tool's colour and a paler one. */
const BRUSH = nib(draftLine(3, 6.4, 97, 5, { seed: 5 }), 8, 5);
const BRUSHED: Partial<Record<CloudWord["weight"], string>> = { 5: "opacity-60", 4: "opacity-30" };

export function WordCloud({
  texts,
  label = "Word cloud",
  max = 40,
}: {
  texts: readonly string[];
  label?: string;
  max?: number;
}) {
  const { words, once, past } = wordCloudView(texts, { max, answers: true });
  if (words.length === 0) {
    return (
      <p className="text-sm text-sub">
        {texts.some(hasWords)
          ? "No words stand out yet: the posts only use common ones, such as “the” and “really”."
          : texts.some((t) => t.trim())
            ? "The posts have no words to count."
            : "No words to show yet."}
      </p>
    );
  }
  const left = [
    once > 0
      ? `${once} ${once === 1 ? "word" : "words"} used in only one post ${once === 1 ? "isn't" : "aren't"} shown.`
      : "",
    // Not "used in fewer posts": the words cut at the cap often tie with the
    // last word shown, and with nothing repeated every word is used once.
    past > 0
      ? `${past} more ${past === 1 ? "word" : "words"} ${past === 1 ? "isn't" : "aren't"} shown: the cloud shows ${max} ${max === 1 ? "word" : "words"} at most.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="space-y-1.5">
      <ul
        aria-label={label}
        className="ink-balloon flex min-w-0 flex-wrap items-baseline justify-center gap-x-4 gap-y-2 py-4"
        data-tail="left"
      >
        {words.map((w) => (
          // A long top word wraps anywhere rather than run past the card on a phone.
          <li
            key={w.word}
            className={cn(
              "relative isolate min-w-0 max-w-full leading-tight [overflow-wrap:anywhere]",
              SIZE[w.weight]
            )}
          >
            {BRUSHED[w.weight] && (
              <svg
                viewBox="0 0 100 12"
                preserveAspectRatio="none"
                className={cn(
                  "pointer-events-none absolute -bottom-0.5 left-0 -z-10 h-[0.45em] w-full",
                  BRUSHED[w.weight]
                )}
                aria-hidden="true"
                focusable="false"
                data-brush={w.weight}
              >
                <path
                  className="ink-paint"
                  d={BRUSH}
                  style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 1 }}
                />
              </svg>
            )}
            {w.word}
            <span className="sr-only">
              : {w.count} {w.count === 1 ? "post" : "posts"}
            </span>
          </li>
        ))}
      </ul>
      {left && <p className="text-xs text-sub">{left}</p>}
    </div>
  );
}
