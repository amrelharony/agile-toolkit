import { draftBox, draftLine, nib } from "@/lib/ink/draft";

const FRAME = draftBox(10, 10, 220, 106, { seed: 4, r: 5 });
const BALLOON =
  "M142 25L205 23.4Q213 23.6 213 32L212 52Q211.6 60 203 60.2L178 61L163.6 73.4L166 61.4L148 61.6Q139.6 61.4 139.4 53L138.4 33Q138.4 25.2 142 25Z";
const DESK = nib(draftLine(11, 92, 229, 91, { seed: 7 }), 2.6, 2);
const THINGS = [
  // A laptop, half open, and a mug: the desk every one of these stories happens at.
  nib("M50 90L54.6 63.4Q55 61 57.6 61L94 60.4Q96.8 60.4 97 63L99.4 89.6", 2.4, 3),
  nib("M45 91.4L105 90.6", 3.2, 4),
  nib(
    "M118 90.4L116.6 75.4L131.4 75L130.6 90M131.2 78.4Q138.6 77.6 138 82.6Q137 86.4 130.8 86.2",
    2.2,
    5
  ),
];
const LINE = nib(FRAME, 2.6, 6);
const BALLOON_LINE = nib(BALLOON, 2.4, 8);

/**
 * A panel nobody has drawn in yet, for a story whose picture can't be shown. It
 * holds the same 1200 × 630 box as a cover, so its card stands as tall as the
 * cards beside it.
 */
export function BlankPanel() {
  return (
    <span className="ink-slot block aspect-[1200/630] w-full bg-surface-deep" data-blank-panel="">
      <svg
        viewBox="0 0 240 126"
        className="pointer-events-none h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-shade" d={FRAME} transform="translate(3 3)" />
        <path className="ink-paint ink-fill-paper" d={FRAME} />
        <path className="ink-fill-sub" d={DESK} />
        {THINGS.map((d) => (
          <path key={d} className="ink-fill-sub" d={d} />
        ))}
        <path className="ink-fill-ink" d={BALLOON_LINE} />
        <path className="ink-fill-ink" d={LINE} />
      </svg>
    </span>
  );
}
