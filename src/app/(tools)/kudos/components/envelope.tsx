import type { ReactNode } from "react";

/** The front of an open envelope: a mouth a little lower in the middle, and the flap folded up from below. */
const MOUTH = "M1.5 3Q100 9 200 17Q300 9 398.5 3";
const FRONT = `${MOUTH}L397 77Q396 82 390 82L10 82Q4 82 3 77Z`;
const FLAP = "M6 80Q100 58 184 40Q200 36 216 40Q300 58 394 80";

/**
 * A finished card standing in the envelope it goes out in. The envelope covers
 * nothing but the card's bottom margin, and no part of it is in the card's picture.
 */
export function Envelope({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="mx-auto max-w-[348px] @[640px]:max-w-[672px]">
        <div className="flex justify-center px-2">{children}</div>
        <svg
          viewBox="0 0 400 84"
          preserveAspectRatio="none"
          className="pointer-events-none relative -mt-2.5 block h-20 w-full @[640px]:h-28 overflow-visible print:hidden"
          aria-hidden="true"
          focusable="false"
          data-envelope=""
        >
          <path d={FRONT} className="ink-paint ink-fill-paper" />
          <path
            d={FRONT}
            className="ink-paint"
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.3 }}
          />
          <path
            d={FLAP}
            className="ink-rule ink-tone-ink"
            strokeWidth={1.75}
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={FRONT}
            className="ink-rule ink-tone-ink"
            strokeWidth={2.25}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    </div>
  );
}
