import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";

/*
 * The paper the timeline is drawn on: a folded map laid open, a panel to a
 * quarter, and a pin where today is. Decorative: the figure's summary says which
 * quarter it is.
 */

/** How far a fold stands up or down, in px. */
const FOLD = 8;
/** Every other fold stands up, along the top and the bottom alike. */
const up = (fold: number) => (fold % 2 === 0 ? 0 : FOLD);

const pct = (part: number, whole: number) => `${(part / whole) * 100}%`;

/** The sheet's outline: along the top from fold to fold, back along the bottom. */
function outline(panels: number): string {
  const folds = Array.from({ length: panels + 1 }, (_, i) => i);
  return `polygon(${[
    ...folds.map((i) => `${pct(i, panels)} ${FOLD - up(i)}px`),
    ...folds.reverse().map((i) => `${pct(i, panels)} calc(100% - ${up(i)}px)`),
  ].join(",")})`;
}

const PIN =
  "M10 25Q8.8 20 4.8 15.2Q1.8 11.6 2 8.2Q2.8 2 10 1.6Q17.4 1.8 18 8.2Q18.4 11.8 15.2 15.4Q11.2 20 10 25Z";
const PIN_LINE = nib(PIN, 2, 4);
const PIN_EYE = nib(ring(10, 8.6, 2.9, 2.9, -2, 0.3), 1.8, 3);

export function MapSheet({
  panels,
  today,
}: {
  panels: number;
  /** Where today falls, in panels from the left; null when it is off the map. */
  today: number | null;
}) {
  const edge = Array.from(
    { length: panels + 1 },
    (_, i) => `${i === 0 ? "M" : "L"}${i} ${FOLD - up(i)}`
  ).join("");
  return (
    <>
      <div className="absolute inset-0 flex bg-card" style={{ clipPath: outline(panels) }}>
        {Array.from({ length: panels }, (_, i) => (
          <span
            key={i}
            className={i % 2 === 0 ? "flex-1" : "ink-tint flex-1 bg-[var(--mark)]"}
            data-panel=""
          />
        ))}
      </div>
      {["top-0", "bottom-0"].map((side) => (
        <svg
          key={side}
          viewBox={`0 0 ${panels} ${FOLD}`}
          preserveAspectRatio="none"
          className={`absolute inset-x-0 ${side} h-2 w-full overflow-visible`}
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={edge}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ))}
      {Array.from({ length: panels + 1 }, (_, i) => {
        const rim = i === 0 || i === panels;
        return (
          <span
            key={i}
            className={rim ? "absolute -ml-px w-0.5 bg-text" : "absolute w-px bg-border"}
            style={{ left: pct(i, panels), top: FOLD - up(i), bottom: up(i) }}
          />
        );
      })}
      {today !== null && (
        <>
          <span
            className="absolute bottom-2 top-14 -ml-px border-l-2 border-dashed border-accent"
            style={{ left: pct(today, panels) }}
            data-today={today}
          />
          <svg
            viewBox="0 0 20 26"
            className="absolute top-8 h-[26px] w-5 -translate-x-1/2"
            style={{ left: pct(today, panels) }}
            focusable="false"
          >
            <path d={PIN} style={{ fill: "var(--accent)" }} />
            <circle className="ink-fill-paper" cx={10} cy={8.6} r={2.9} />
            <path className="ink-fill-ink" d={PIN_LINE} />
            <path className="ink-fill-ink" d={PIN_EYE} />
          </svg>
        </>
      )}
    </>
  );
}
