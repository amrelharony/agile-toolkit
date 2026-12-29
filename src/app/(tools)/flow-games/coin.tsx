import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { Flip } from "@/lib/flow-games/featureban";
import { cn } from "@/lib/utils";

const BODY = disc(20, 20, 17.2);
const RIM = nib(ring(20, 20, 17.2, 17.2, -2.1, 0.25), 2.6, 3);
/** A face in profile, looking right. */
const FACE =
  "M24.8 31L24.6 27Q28 26.4 28.2 24.2L28.4 21.8L30.4 21L28.2 17Q28 9.6 20.4 9.4Q12 9.8 11.8 17.4Q11.8 21.6 14.8 24.4L14.4 31";
const LEAF = "M11.6 28.4Q9.4 13.4 29.6 10.4Q31.4 28.4 14.4 27.4";
const VEINS = "M9.8 31.4Q16 22.4 24.4 16.2M16.4 22.8L16.2 17.2M20.4 19.4L26 19.8";
const SIDES: Readonly<Record<Flip, { fill: string; line: string }>> = {
  heads: { fill: `${FACE}Z`, line: nib(FACE, 2.2, 4) },
  tails: { fill: `${LEAF}Z`, line: nib(`${LEAF}${VEINS}`, 2, 5) },
};

/** One side of a coin: painted when it came up, in outline while it is only one of two. */
export function CoinSide({ side, up, className }: { side: Flip; up: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("pointer-events-none h-7 w-7 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-coin={up ? `${side}-up` : side}
    >
      <path className="ink-paint ink-fill-paper" d={BODY} />
      {up && (
        <>
          <path className="ink-paint ink-fill-warning" d={BODY} />
          <path
            className="ink-paint ink-fill-paper"
            d={SIDES[side].fill}
            style={{ opacity: 0.7 }}
          />
        </>
      )}
      <path className="ink-fill-ink" d={RIM} />
      <path className="ink-fill-ink" d={SIDES[side].line} />
    </svg>
  );
}
