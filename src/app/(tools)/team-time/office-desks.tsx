import { PoleFlag } from "@/components/ink/ruler";
import { PersonBadge } from "@/components/ink/person-badge";
import { draftLine, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** Places drawn for a day. A bigger office's last ones say how many more are taken, and empty. */
export const DESKS_DRAWN = 8;

const TOP = "M2 4.2L32 3.8L32 8L2 8.4Z";
const DESK = nib(`${TOP}M5.4 8.4L5 17M28.6 8L29 17`, 1.9, 4);
const BARE = `${draftLine(2, 6, 32, 6)}M5.4 7L5 17M28.6 7L29 17`;

function Desk({ taken }: { taken: boolean }) {
  return (
    <svg viewBox="0 0 34 18" className="-mt-1 h-[1.125rem] w-[2.125rem]" focusable="false">
      {taken ? (
        <>
          <path className="ink-paint ink-fill-wood" d={TOP} />
          <path className="ink-fill-ink" d={DESK} />
        </>
      ) : (
        <path
          className="ink-rule ink-tone-sub"
          d={BARE}
          strokeWidth={1.4}
          strokeDasharray="2.6 3"
        />
      )}
    </svg>
  );
}

/** The desks there was no room to draw one by one. */
function Others({ count, taken }: { count: number; taken: boolean }) {
  return (
    <span className="inline-flex flex-col items-center" data-desk={taken ? "more" : "more-empty"}>
      <span
        className={cn(
          "flex h-7 items-center text-xs font-semibold tabular-nums",
          taken ? "text-text" : "text-sub"
        )}
      >
        +{count}
      </span>
      <Desk taken={taken} />
    </span>
  );
}

/**
 * One office on one day: a desk for everybody who works there, with who is in sitting at
 * theirs and the others left empty. The anchor day has a flag. Decorative: the count and
 * the names are written under it.
 */
export function OfficeDesks({
  names,
  seats,
  anchor,
}: {
  /** Who is in. */
  names: readonly string[];
  /** Everybody of this office. */
  seats: number;
  anchor: boolean;
}) {
  const free = Math.max(0, seats - names.length);
  const each = names.length + free <= DESKS_DRAWN;
  const room = each ? DESKS_DRAWN : DESKS_DRAWN - (free > 0 ? 1 : 0);
  const shown = names.slice(0, names.length > room ? room - 1 : room);
  const more = names.length - shown.length;
  return (
    <span aria-hidden="true" className="relative flex flex-wrap items-end gap-x-1 gap-y-1.5 pr-5">
      {shown.map((name, i) => (
        <span key={i} className="inline-flex flex-col items-center" data-desk="taken">
          <span className="relative z-0">
            <PersonBadge name={name} className="h-7 w-7" />
          </span>
          <span className="relative z-10">
            <Desk taken />
          </span>
        </span>
      ))}
      {more > 0 && <Others count={more} taken />}
      {!each && free > 1 ? (
        <Others count={free} taken={false} />
      ) : (
        Array.from({ length: free }, (_, i) => (
          <span key={i} className="inline-flex flex-col items-center" data-desk="empty">
            <Desk taken={false} />
          </span>
        ))
      )}
      {anchor && (
        <PoleFlag color="var(--success)" className="absolute right-0 top-0 h-7 w-[1.1rem]" />
      )}
    </span>
  );
}
