"use client";

/**
 * On the day: "Now and next" by the clock (the slot on now and the next
 * one, with their sessions and spaces), a link to Facilitator Timers for
 * the break screen, and the principles card in our own words with the
 * method's credit. The clock and today are the browser's, empty while the
 * page prerenders, so nothing here differs between the server's HTML and
 * the first render.
 */

import type { ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import { Clock, Lightbulb } from "lucide-react";
import { AmrBeside } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import { useClientToday } from "@/hooks/use-client-today";
import { AMR_THAT_IS_A_WRAP } from "@/lib/mascot/pictures/that-is-a-wrap";
import {
  OPEN_SPACE_CREDIT,
  OPEN_SPACE_PRINCIPLES,
  dayLabel,
  goingOf,
  nowAndNext,
  oneLine,
  sessionsInSlot,
  slotTimes,
} from "@/lib/open-space/model";
import type { OpenSpaceEvent, OpenSpaceSlot } from "@/lib/stores/workspace-types";
import { useClockMinutes } from "./use-clock";

function SlotSessions({
  event,
  slot,
  label,
}: {
  event: OpenSpaceEvent;
  slot: OpenSpaceSlot;
  label: string;
}) {
  const sessions = sessionsInSlot(event, slot.id);
  const times = slotTimes(slot);
  return (
    <section aria-label={label} className="min-w-0 space-y-1">
      <h4 className="text-sm font-semibold text-text">
        {label}: {slot.label}
        {times && times !== slot.label ? ` (${times})` : ""}
      </h4>
      {sessions.length === 0 ? (
        <p className="text-sm text-sub">No session is placed in this slot.</p>
      ) : (
        <ul className="space-y-1 text-sm text-text">
          {sessions.map((s) => (
            <li key={s.id} className="break-words">
              <span className="font-medium">
                {event.spaces.find((sp) => sp.id === s.col)?.name ?? ""}
              </span>
              : {oneLine(s.text) || "Untitled session"}
              <span className="text-sub">
                {s.owner ? ` · ${s.owner}` : ""} · {goingOf(s)} going
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function OnTheDay({ event }: { event: OpenSpaceEvent }) {
  const today = useClientToday();
  const minutes = useClockMinutes();
  const onTheDay = !event.date || event.date === today;
  const { now, next } = minutes === null ? { now: null, next: null } : nowAndNext(event, minutes);
  const timed = event.slots.some((s) => s.start);

  let body: ReactNode;
  if (!today || minutes === null) body = null;
  else if (!onTheDay) {
    body = (
      <p className="text-sm text-sub">Now and next shows on the day: {dayLabel(event.date)}.</p>
    );
  } else if (!timed) {
    body = (
      <p className="text-sm text-sub">
        Give the time slots a start in Set up, and Now and next follows the clock.
      </p>
    );
  } else if (!now && !next) {
    body = (
      <AmrBeside picture={AMR_THAT_IS_A_WRAP}>
        <p className="text-sm text-sub">The last slot is over for today.</p>
      </AmrBeside>
    );
  } else {
    body = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        {now ? (
          <SlotSessions event={event} slot={now} label="Now" />
        ) : (
          <p className="text-sm text-sub">Nothing is on right now.</p>
        )}
        {next && <SlotSessions event={event} slot={next} label="Next" />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionCard title="Now and next" icon={Clock} contentClassName="space-y-3">
        {body}
        <p className="text-sm text-sub">
          For the breaks, put a countdown on the shared screen with{" "}
          <Link
            href="/facilitator-timers"
            className="font-medium text-accent underline underline-offset-2 pointer-coarse:inline-block pointer-coarse:py-3"
          >
            Facilitator Timers
          </Link>
          .
        </p>
      </SectionCard>
      <SectionCard title="How an open space works" icon={Lightbulb} contentClassName="space-y-2">
        <ul className="list-disc space-y-1 pl-5 text-sm text-text">
          {OPEN_SPACE_PRINCIPLES.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="text-xs text-sub">{OPEN_SPACE_CREDIT}</p>
      </SectionCard>
    </div>
  );
}
