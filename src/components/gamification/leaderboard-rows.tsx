import { PersonBadge } from "@/components/ink/person-badge";
import { PlaceMark } from "@/components/ink/place-mark";
import type { LeaderboardRow } from "@/lib/gamification/supabase-sync";
import { PrestigeCrown } from "./level-rosette";

/** The leaderboard's rows, best first: a medal for the first three, a circled number after them. */
export function LeaderboardRows({ rows }: { rows: LeaderboardRow[] }) {
  return (
    <div className="space-y-1">
      {rows.map((r, i) => {
        const name = r.display_name || `Anonymous ${r.visitor_id.slice(0, 6)}`;
        return (
          <div
            key={r.visitor_id}
            data-testid="leaderboard-row"
            className="grid grid-cols-[auto_1fr_auto] gap-2 items-center rounded border border-border bg-surface px-2 py-1 text-xs"
          >
            <span className="flex min-w-8 justify-center">
              <PlaceMark place={i + 1} />
              <span className="sr-only">#{i + 1}</span>
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <PersonBadge
                name={name}
                // Nobody's initials: "Anonymous 3fa…" would pass for an A. A.
                initials={r.display_name ? undefined : "?"}
                className="h-7 w-7"
              />
              <span className="text-text truncate">{name}</span>
            </span>
            <span className="flex items-center justify-end gap-2 font-data">
              {r.prestige > 0 && (
                <span className="flex items-center gap-1 text-warning">
                  <PrestigeCrown />
                  {r.prestige}
                </span>
              )}
              <span className="text-text">L{r.level}</span>
              <span className="text-sub text-right min-w-14">{r.xp.toLocaleString()}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
