import { InkArt } from "@/components/ink/ink-art";
import { ASK, ASSISTANT, NODS } from "@/lib/ink/drawings/options/book-standup";

const PERSON = "-mx-0.5 h-[3.375rem] w-[3.375rem] shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]";
const TOP = "M1 1.6L99.2 1L98.6 9.4L1.6 10Z";

/**
 * Volume 2's question as a picture: a meeting assistant holds up its page for
 * Friday, half the table nods and the other half asks. Decorative: the words
 * beside it tell the story. Not a cover, which the book has of its own.
 */
export function StandupScene() {
  return (
    <div
      aria-hidden="true"
      data-standup-scene=""
      className="ink-slot pointer-events-none mx-auto w-fit max-w-full shrink-0 @[52rem]:mx-0"
    >
      <div className="flex items-end justify-center px-2">
        {NODS.map((d) => (
          <InkArt key={d.name} drawing={d} still rich className={PERSON} />
        ))}
        <InkArt
          drawing={ASSISTANT}
          still
          rich
          className="mx-1 h-[6.5rem] w-[6.5rem] shrink-0 sm:h-32 sm:w-32"
        />
        {ASK.map((d) => (
          <InkArt key={d.name} drawing={d} still rich className={PERSON} />
        ))}
      </div>
      {/* The table they sit at, over the line where each of them is cut off. */}
      <svg
        viewBox="0 0 100 20"
        preserveAspectRatio="none"
        className="relative -mt-2 block h-7 w-full sm:-mt-2.5"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={TOP} />
        <path className="ink-paint ink-fill-wood" d={TOP} />
        <path
          className="ink-rule ink-tone-ink"
          d={`${TOP}M10 10L9 19.4M90 9.6L91 19.2`}
          strokeWidth={2.25}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
