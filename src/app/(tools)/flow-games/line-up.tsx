import type { CSSProperties } from "react";
import { PersonBadge } from "@/components/ink/person-badge";
import { playerLetter } from "@/lib/flow-games/featureban";
import type { FlowGameRun } from "@/lib/flow-games/state";
import { nib } from "@/lib/ink/draft";
import { disc } from "@/lib/ink/pen";
import { PIGMENT_VAR } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { DOT_PAINTS, SEAT_PAINTS } from "./pictures";

const ARROW = nib("M2 8.4Q9 6.8 17 7.8M12.4 3.2L18 7.8L12.8 12", 2, 3);
const TWO_DOTS = disc(7, 5, 3.4) + disc(16, 5, 3.4);

/** The coat of a player's cards in coin-flip kanban, for `.ink-note`. */
export const cardCoat = (seat: number) =>
  ({ "--note": PIGMENT_VAR[SEAT_PAINTS[seat % SEAT_PAINTS.length]] }) as CSSProperties;

/** A player's card in small: their letter on their paint. */
function CardTag({ seat }: { seat: number }) {
  return (
    <span
      className="ink-note inline-flex h-9 w-8 items-center justify-center font-data text-sm text-text"
      style={cardCoat(seat)}
    >
      {playerLetter(seat)}
    </span>
  );
}

/**
 * Who plays, in seat order, under the line that names them: stations with the work
 * going from one to the next (in the dot game each with the dots it adds), and in
 * coin-flip kanban each player's letter as it stands on their cards. Decorative.
 */
export function LineUp({ run, className }: { run: FlowGameRun; className?: string }) {
  if (run.players.length === 0) return null;
  const stations = run.game === "penny" || run.game === "dots";
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} aria-hidden="true">
      {run.players.map((name, seat) => (
        <span key={seat} className="inline-flex items-center gap-1.5" data-seat={seat}>
          {run.game === "featureban" ? (
            <CardTag seat={seat} />
          ) : (
            <span className="inline-flex flex-col items-center gap-0.5">
              <PersonBadge name={name} />
              {run.game === "dots" && (
                <svg viewBox="0 0 23 10" className="h-2.5 w-6" focusable="false">
                  <path
                    className={`ink-fill-${DOT_PAINTS[seat % DOT_PAINTS.length]}`}
                    d={TWO_DOTS}
                  />
                </svg>
              )}
            </span>
          )}
          {stations && seat < run.players.length - 1 && (
            <svg viewBox="0 0 20 15" className="h-4 w-5 shrink-0" focusable="false">
              <path className="ink-fill-sub" d={ARROW} />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}
