"use client";

import { Sun } from "lucide-react";
import { DayClock, minuteOf } from "@/components/ink/day-clock";
import { SectionCard } from "@/components/shared/section-card";
import { shiftIndex, type StandupPlaces, type StandupShift } from "@/lib/standup/entries";
import type { StandupEntry } from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { localTimeText } from "@/lib/team-time/format";
import { addDays } from "@/lib/impediments/model";
import { cn } from "@/lib/utils";
import { MemberBadge } from "./marks";
import { RelayLeg } from "./relay-leg";

export interface HandoverRow {
  /** The shift: the places on one clock. */
  place: StandupShift;
  /** Their clock now: "Tue 07:30". */
  localTime: string;
  /** The people Team Time puts there, as they post. */
  people: string[];
  /** Hand-overs left there today or yesterday, newest first. */
  notes: { member: string; date: string; text: string }[];
  next: StandupShift;
  /** Someone at the next place has posted today. */
  nextPosted: boolean;
}

/**
 * The follow-the-sun chain for the Hand-overs panel: each shift east to
 * west (the places on one clock), its clock now, the people there (from the
 * roster and today's and yesterday's posters), the hand-over notes from
 * updates dated today or yesterday, and whether the next shift has posted
 * today. `chain` is the page's one chain (shiftChain over Team Time's
 * places, today), the one the form's hint, the digest and Amr read, so a
 * hand-over names the same next place everywhere. Null with fewer than two
 * shifts.
 */
export function handoverRows({
  entries,
  places,
  chain,
  roster,
  today,
  now,
}: {
  entries: readonly StandupEntry[];
  places: StandupPlaces | undefined;
  chain: readonly StandupShift[];
  roster: readonly string[];
  today: string;
  now: Date;
}): HandoverRow[] | null {
  if (!places || chain.length < 2) return null;
  const yesterday = addDays(today, -1);
  const recent = entries.filter((e) => e.date === today || e.date === yesterday);
  const names = new Map<string, string>();
  for (const n of [...roster, ...recent.map((e) => e.member)]) {
    const key = nameKey(n);
    if (key && !names.has(key)) names.set(key, n.trim());
  }
  const at = (member: string) => shiftIndex(chain, places.get(nameKey(member)));
  return chain.map((place, here) => {
    const after = (here + 1) % chain.length;
    const next = chain[after];
    const people = Array.from(names.entries())
      .filter(([key]) => shiftIndex(chain, places.get(key)) === here)
      .map(([, name]) => name);
    const notes = recent
      .filter((e) => at(e.member) === here && (e.handoff ?? "").trim())
      .sort((a, b) => b.date.localeCompare(a.date) || b.timestamp - a.timestamp)
      .map((e) => ({ member: e.member, date: e.date, text: (e.handoff ?? "").trim() }));
    let localTime = "";
    try {
      localTime = localTimeText(place.zone, now);
    } catch {
      localTime = "";
    }
    return {
      place,
      localTime,
      people,
      notes,
      next,
      nextPosted: entries.some((e) => e.date === today && at(e.member) === after),
    };
  });
}

/** A shift's clock now, or the place for one where its time isn't known. */
function ShiftClock({ time }: { time: string }) {
  const minute = minuteOf(time.slice(-5));
  if (minute === null)
    return (
      <span
        className="mb-1 ml-1 mt-2.5 h-[2.125rem] w-[2.125rem] shrink-0 rounded-full border-2 border-dashed border-sub bg-card"
        aria-hidden="true"
      />
    );
  return <DayClock minute={minute} className="h-12 w-12" />;
}

/** As many shifts as stand side by side on a wide card; more go down the page. */
const ACROSS = 4;
/** The faces beside the names, three on a phone: a big office's names say the rest. */
const FACES = 5;

/**
 * Follow the sun, in async mode: the shift chain east to west and back as
 * a relay. Each place's clock now with its sun or moon, the hand-overs left
 * there today or yesterday, and the way to the next place, whole once
 * somebody there has posted today.
 */
export function HandoversPanel({ rows, today }: { rows: HandoverRow[]; today: string }) {
  const chain = rows.map((r) => r.place.label);
  const across = rows.length <= ACROSS;
  return (
    <SectionCard title="Hand-overs" icon={Sun} className="min-w-0">
      <div className="@container" data-handovers>
        <p className="mb-4 break-words text-sm text-sub">
          {chain.join(" → ")} → back to {chain[0]}
        </p>
        <ol
          className={cn("flex flex-col", across && "@3xl:flex-row")}
          aria-label="Shifts, east to west"
        >
          {rows.map((r, i) => (
            <li
              key={`${r.place.label}|${r.place.zone}`}
              className={cn(
                "flex min-w-0 gap-3",
                across && "@3xl:flex-1 @3xl:basis-0 @3xl:flex-col"
              )}
            >
              <span
                className={cn("flex w-12 shrink-0 flex-col", across && "@3xl:w-full @3xl:flex-row")}
              >
                <ShiftClock time={r.localTime} />
                <RelayLeg
                  posted={r.nextPosted}
                  carried={r.notes.length > 0}
                  last={i === rows.length - 1}
                  across={across}
                />
              </span>
              <div
                className={cn(
                  "min-w-0 flex-1 space-y-1.5 pb-6 pt-1.5",
                  across && "@3xl:pb-0 @3xl:pr-5 @3xl:pt-0"
                )}
              >
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="min-w-0 font-medium text-text">{r.place.label}</span>
                  {r.localTime && (
                    <span className="font-data text-xs text-sub">{r.localTime} there</span>
                  )}
                </p>
                {r.people.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span
                      className="flex shrink-0 -space-x-1.5 max-sm:[&>:nth-child(n+4)]:hidden"
                      aria-hidden="true"
                    >
                      {r.people.slice(0, FACES).map((name) => (
                        <MemberBadge key={name} name={name} />
                      ))}
                    </span>
                    <p className="min-w-0 break-words text-xs text-sub">{r.people.join(", ")}</p>
                  </div>
                )}
                {r.notes.length > 0 ? (
                  <ul className="space-y-2">
                    {r.notes.map((n) => (
                      <li
                        key={`${n.member}-${n.date}`}
                        className="ink-note break-words px-2.5 py-1.5 text-sm text-text"
                      >
                        <span className="font-medium">{n.member}</span>
                        {n.date !== today ? " (yesterday)" : ""} to {r.next.label}: {n.text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-sub">No hand-over left here today or yesterday.</p>
                )}
                <p className={r.nextPosted ? "text-xs text-success" : "text-xs text-warning"}>
                  {r.next.label} {r.nextPosted ? "has posted today." : "hasn't posted today yet."}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </SectionCard>
  );
}
