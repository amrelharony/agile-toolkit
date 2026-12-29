import { draftBox, nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

export type Lamp = "red" | "amber" | "green";

const HOUSING = draftBox(4, 4, 24, 58, { seed: 3, r: 7 });
const LAMPS: { lamp: Lamp; y: number; fill: string }[] = [
  { lamp: "red", y: 14.6, fill: "var(--danger)" },
  { lamp: "amber", y: 33, fill: "var(--warning)" },
  { lamp: "green", y: 51.4, fill: "var(--success)" },
];
const FRAME = nib(HOUSING, 2.6, 4);
const RINGS = LAMPS.map(({ y }, i) => nib(ring(16, y, 7, 7, -2.2 + i, 0.24), 1.8, i + 2));
const POST = nib("M16.2 62.4L15.8 76M8.6 76.6Q16 75.2 23.6 76.2", 3, 7);

/**
 * A traffic light with one lamp lit, or none. Where the lamp stands says the
 * same as its colour, so it can be told apart without seeing colour; the words
 * beside it still carry the state, and the drawing is decorative.
 */
export function TrafficLight({
  lit,
  post = false,
  className,
}: {
  lit: Lamp | null;
  /** Stands on a post: for one that stands alone. */
  post?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox={post ? "0 0 32 80" : "0 0 32 66"}
      className={cn("pointer-events-none h-12 w-auto shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-lit={lit ?? "none"}
    >
      {post && <path className="ink-fill-ink" d={POST} />}
      <path className="ink-shade" d={HOUSING} transform="translate(2 2)" />
      <path className="ink-paint ink-fill-paper" d={HOUSING} />
      {LAMPS.map(({ lamp, y, fill }) => (
        <circle
          key={lamp}
          cx={16}
          cy={y}
          r={6.6}
          fill={lamp === lit ? fill : "var(--surface-deep)"}
        />
      ))}
      {LAMPS.map(({ lamp, y }) =>
        lamp === lit ? (
          <path
            key={lamp}
            d={`M12.2 ${y - 1.6}Q12.8 ${y - 4.2} 15.4 ${y - 4.4}`}
            fill="none"
            stroke="white"
            strokeOpacity={0.75}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        ) : null
      )}
      {RINGS.map((d) => (
        <path key={d} className="ink-fill-ink" d={d} />
      ))}
      <path className="ink-fill-ink" d={FRAME} />
    </svg>
  );
}
