import { PoleFlag } from "@/components/ink/ruler";
import type { AgreementRow, AgreementVerdict } from "@/lib/hitl/agreement";
import { cn } from "@/lib/utils";

/**
 * Each share where it lies from 0 to 100%: a dot on its likely range, and the
 * team's bar as one line down all the rows. Beside the words from sm up, under
 * them on a phone, where every row carries the bar's flag itself.
 */

const place = (percent: number) => `${Math.max(0, Math.min(100, percent))}%`;

/** Only a feature clear of the bar, or right at it, has a colour; the words say which. */
const DOT: Record<AgreementVerdict, string> = {
  above: "bg-success",
  below: "bg-danger",
  at: "bg-accent",
  unclear: "bg-card",
};

export function AgreementRuler({ row, bar }: { row: AgreementRow; bar?: number }) {
  // On a phone the range runs under the flag's cloth, not through it.
  const height = bar === undefined ? "top-1/2" : "top-[1.375rem] sm:top-1/2";
  return (
    <span
      className={cn(
        // Its lines are backgrounds, and a printer leaves those out unless told.
        "pointer-events-none mt-1 block px-2 [print-color-adjust:exact] sm:absolute sm:-top-px sm:bottom-0 sm:right-0 sm:mt-0 sm:h-auto sm:w-1/2",
        bar === undefined ? "h-6" : "h-8"
      )}
      aria-hidden="true"
      data-ruler=""
    >
      <span className="relative block h-full">
        {[0, 50, 100].map((x) => (
          <span
            key={x}
            className="absolute inset-y-0 w-px -translate-x-1/2 bg-rule"
            style={{ left: `${x}%` }}
          />
        ))}
        {bar !== undefined && (
          <>
            <span
              className="absolute inset-y-0 hidden w-0.5 -translate-x-1/2 bg-accent sm:block"
              style={{ left: place(bar) }}
              data-bar=""
            />
            <PoleFlag
              className="absolute top-0 sm:hidden"
              style={{ left: `calc(${place(bar)} - 2.5px)` }}
            />
          </>
        )}
        <span
          className={cn("absolute h-2.5 -translate-y-1/2 border-x-2 border-text", height)}
          style={{ left: place(row.low * 100), right: place(100 - row.high * 100) }}
          data-range=""
        >
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-text" />
        </span>
        <span
          className={cn(
            "absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-text",
            height,
            bar === undefined ? "bg-sub" : DOT[row.verdict]
          )}
          style={{ left: place(row.share * 100) }}
          data-share=""
        />
      </span>
    </span>
  );
}

/** The bar's flag, standing on the first row's line. */
export function BarFlag({ bar }: { bar: number }) {
  return (
    <div className="ml-[50%] hidden h-6 px-2 sm:block" aria-hidden="true">
      <div className="relative h-full">
        <PoleFlag className="absolute bottom-0" style={{ left: `calc(${place(bar)} - 2.5px)` }} />
      </div>
    </div>
  );
}

/** What the rulers measure, under the last of them. */
export function AgreementAxis() {
  return (
    <div className="px-2 text-xs text-sub sm:ml-[50%]" aria-hidden="true">
      <div className="relative h-5 border-t-[1.5px] border-sub">
        {[0, 50, 100].map((x) => (
          <span key={x} className="absolute top-0.5 -translate-x-1/2" style={{ left: `${x}%` }}>
            {x}%
          </span>
        ))}
      </div>
    </div>
  );
}
