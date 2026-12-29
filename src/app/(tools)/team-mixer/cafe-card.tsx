"use client";

import { useId } from "react";
import { AlertTriangle, Coffee, Info } from "lucide-react";
import { InkCircle } from "@/components/ink/ink-circle";
import { SectionCard } from "@/components/shared/section-card";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  GroupTable,
  HostStar,
  tablePaint,
} from "@/lib/realtime/show-room/renderers/team-mixer-table";
import { cafeMoves } from "@/lib/team-mixer/cafe";
import { BROKEN_KINDS, groupLabel } from "@/lib/team-mixer/model";
import type { MixerCafe } from "@/lib/team-mixer/state";
import { cn } from "@/lib/utils";

export interface CafeCardProps {
  cafe: MixerCafe;
  onShowRound: (index: number) => void;
}

/** A table's number on a coin of its own paint, so a person's way through the rounds reads across. */
function TableCoin({ table }: { table: number }) {
  return (
    <InkCircle
      decorative
      seed={table}
      paint={tablePaint(table)}
      className="h-6 w-6 font-data text-xs"
    >
      {/* Written by CSS: copied or read out, a cell says "Table 2" and no more. */}
      <span className="before:content-[attr(data-n)]" data-n={table + 1} />
    </InkCircle>
  );
}

/**
 * A World Café plan: pick a round to see its tables (hosts stay, guests
 * move), and the whole session person by person, "who goes where": a line
 * each on a phone, a table from sm up.
 */
export function CafeCard({ cafe, onShowRound }: CafeCardProps) {
  const round = cafe.rounds[cafe.current];
  const hosts = cafe.rounds[0].map((t) => t.host);
  const moves = Array.from(cafeMoves({ hosts, rounds: cafe.rounds }).entries());
  const label = (i: number) => round[i]?.name || groupLabel("cafe", i);
  /** Table `t` in round `r`, by its name when it has one. */
  const tableName = (r: number, t: number) => cafe.rounds[r]?.[t]?.name || groupLabel("cafe", t);
  const whereId = useId();

  return (
    <SectionCard title="World Café plan" icon={Coffee}>
      <div className="space-y-4">
        {cafe.title && <p className="break-words text-sm text-sub">{cafe.title}</p>}
        {cafe.rounds.length > 1 && (
          <ToggleGroup
            label="Round on screen"
            options={cafe.rounds.map((_, i) => ({ value: i, label: `Round ${i + 1}` }))}
            value={cafe.current}
            onValueChange={onShowRound}
          />
        )}
        <h3 className="text-sm font-semibold text-text">
          Round {cafe.current + 1} of {cafe.rounds.length}
        </h3>
        <ul
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3"
          aria-label={`Round ${cafe.current + 1} tables`}
        >
          {round.map((t, i) => (
            <li
              key={i}
              className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border border-border bg-card p-3 print:break-inside-avoid"
            >
              <div className="min-w-0 flex-1 basis-24">
                <p className="break-words font-semibold text-text">{label(i)}</p>
                <p className="break-words text-sm text-sub">Host: {t.host}</p>
                <ul className="mt-1.5 space-y-1" aria-label={`${label(i)} guests`}>
                  {t.guests.map((p) => (
                    <li key={p} className="break-words text-sm text-text">
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <GroupTable cafe people={[t.host, ...t.guests]} number={i + 1} />
            </li>
          ))}
        </ul>

        {cafe.issues.length > 0 && (
          <ul className="space-y-1.5" aria-label="About this plan">
            {cafe.issues.map((issue, i) => {
              const broken = BROKEN_KINDS.has(issue.kind);
              return (
                <li key={i} className="flex items-start gap-2 text-sm text-text">
                  {broken ? (
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                      role="img"
                      aria-label="Rule broken"
                    />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
                  )}
                  <span className={cn("min-w-0 break-words", broken && "font-medium")}>
                    {issue.text}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <div className="space-y-2">
          <h3 id={whereId} className="text-sm font-semibold text-text">
            Who goes where
          </h3>
          {/* On a phone, one line per person: a table of rounds would need
              sideways scrolling there. */}
          <ul className="space-y-1.5 sm:hidden" aria-labelledby={whereId}>
            {moves.map(([name, tables]) => {
              const host = hosts.indexOf(name);
              return (
                <li key={name} className="rounded-md border border-border bg-card px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="min-w-0 break-words text-sm font-medium text-text">
                      {name}
                      {host >= 0 && (
                        <span className="ml-1 text-xs font-normal text-sub">(host)</span>
                      )}
                    </p>
                    <span className="flex flex-wrap items-center gap-1" aria-hidden="true">
                      {host >= 0 && <HostStar />}
                      {(host >= 0 ? [host] : tables).map((t, r) =>
                        t >= 0 ? <TableCoin key={r} table={t} /> : null
                      )}
                    </span>
                  </div>
                  <p className="break-words text-sm text-sub">
                    {host >= 0
                      ? `${tableName(0, host)}, every round.`
                      : tables.map((t, r) => (
                          <span
                            key={r}
                            className={cn(r === cafe.current && "font-medium text-text")}
                          >
                            {r > 0 && " · "}
                            Round {r + 1}: {t >= 0 ? tableName(r, t) : "no table"}
                          </span>
                        ))}
                  </p>
                </li>
              );
            })}
          </ul>
          {/* From sm up, a table: it scrolls inside its own box (by keyboard
              too), with the names pinned while the rounds scroll. */}
          <div
            role="region"
            aria-labelledby={whereId}
            tabIndex={0}
            className="hidden max-w-full overflow-x-auto rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block"
          >
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Each person&apos;s table, round by round</caption>
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="sticky left-0 bg-card px-3 py-2 font-medium text-text">
                    Person
                  </th>
                  {cafe.rounds.map((_, r) => (
                    <th
                      key={r}
                      scope="col"
                      className={cn(
                        "whitespace-nowrap px-3 py-2 font-medium text-text",
                        r === cafe.current && "bg-accent/10"
                      )}
                    >
                      Round {r + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {moves.map(([name, tables]) => (
                  <tr key={name} className="border-b border-border last:border-b-0">
                    <th
                      scope="row"
                      className="sticky left-0 bg-card px-3 py-1.5 font-normal text-text"
                    >
                      {name}
                      {hosts.includes(name) && (
                        <>
                          <span className="ml-1 text-xs text-sub">(host)</span>
                          <HostStar className="ml-1 inline-block align-[-2px]" />
                        </>
                      )}
                    </th>
                    {tables.map((t, r) => (
                      <td
                        key={r}
                        className={cn(
                          "whitespace-nowrap px-3 py-1.5 text-text",
                          r === cafe.current && "bg-accent/10"
                        )}
                      >
                        {t >= 0 ? (
                          <span className="inline-flex items-center gap-1.5">
                            <TableCoin table={t} />
                            {tableName(r, t)}
                          </span>
                        ) : (
                          "-"
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
