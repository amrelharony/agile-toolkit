"use client";

/**
 * The themes across the interviews, counted per participant (one person
 * tagging "pricing" on five quotes is one voice): each is a toggle that
 * shows the quotes behind it across interviews, with who said them (a
 * pseudonym while anonymising is on) and a way to open that interview.
 * A theme is counted and toggled by its tag as stored, and named through
 * `label` (the anonymised copy's reading of it while anonymising is on).
 */

import { useState } from "react";
import { Hash, X } from "lucide-react";
import { Balloon } from "@/components/ink/balloon";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { quotesTagged, type ThemeCount } from "@/lib/interviews/model";
import type { Interview } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { RaisedBy, SpeakerBadge } from "./marks";
import { themeBadge } from "./view";

/** Themes shown before "Show all". */
export const THEMES_SHOWN = 24;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const asStored = (tag: string) => tag;

export function ThemePanel({
  themes,
  people,
  active,
  label = asStored,
  onToggle,
}: {
  themes: readonly ThemeCount[];
  /** Distinct participants across every interview. */
  people: number;
  active: string | null;
  /** A theme's name as shown. */
  label?: (tag: string) => string;
  onToggle: (tag: string) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? themes : themes.slice(0, THEMES_SHOWN);
  return (
    <SectionCard
      title="Themes"
      icon={Hash}
      titleSuffix={<span className="text-xs text-sub">by participants who raised them</span>}
    >
      <ul
        className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-2"
        aria-label="Themes, most participants first"
      >
        {shown.map((t) => {
          const on = active === t.tag;
          return (
            <li key={t.tag} className="min-w-0">
              <button
                type="button"
                aria-pressed={on}
                // The visible text, plus the quote count it leaves out.
                aria-label={`${label(t.tag)} · ${themeBadge(t, people)} (${plural(t.quotes, "quote")})`}
                onClick={() => onToggle(t.tag)}
                className={cn(
                  "min-touch-coarse flex h-full w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-left text-xs text-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  on
                    ? "border-text bg-accent/20 outline outline-1 outline-text"
                    : "border-border bg-card hover:bg-accent/10"
                )}
              >
                <span
                  className={cn(
                    "min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]",
                    // A theme typed as a sentence takes the line, not five beside the heads.
                    label(t.tag).length > 24 ? "basis-full" : "basis-24"
                  )}
                >
                  {label(t.tag)}
                </span>
                <RaisedBy count={t.participants} people={people} />
                <span className="shrink-0 text-sub">
                  <span className="sr-only">· </span>
                  {themeBadge(t, people)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {themes.length > THEMES_SHOWN && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="mt-2"
          onClick={() => setAll((v) => !v)}
        >
          {all ? "Show fewer" : `Show all ${themes.length}`}
        </Button>
      )}
    </SectionCard>
  );
}

/** The quotes tagged `tag`, across interviews, as the page shows them (anonymised or not). */
export function TaggedQuotes({
  tag,
  label = asStored,
  interviews,
  shownAs,
  onOpen,
  onClear,
}: {
  tag: string;
  /** The theme's name as shown. */
  label?: (tag: string) => string;
  interviews: readonly Interview[];
  /** How each interview reads here: anonymised while the toggle is on. */
  shownAs: (i: Interview) => Interview;
  onOpen: (interviewId: string) => void;
  onClear: () => void;
}) {
  const found = quotesTagged(interviews, tag);
  const name = label(tag);
  return (
    <section
      aria-label={`Quotes tagged ${name}`}
      className="space-y-3 rounded-lg border border-accent/30 bg-card p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 text-sm font-semibold text-text">
          Quotes tagged “{name}” ({found.length})
        </h2>
        <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={onClear}>
          <X aria-hidden="true" />
          Clear filter
        </Button>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-x-4 gap-y-5">
        {found.map(({ interview, quote }) => {
          const view = shownAs(interview);
          const text = view.quotes.find((q) => q.id === quote.id)?.text ?? "";
          return (
            <li key={quote.id} className="flex flex-col">
              <Balloon>
                <blockquote className="whitespace-pre-line break-words text-sm text-text">
                  “{text.trim()}”
                </blockquote>
              </Balloon>
              <div className="mt-2 flex items-center gap-2 text-xs text-sub">
                <SpeakerBadge name={view.participant} />
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {view.participant || "Unnamed"} · {(interview.date ?? "").slice(0, 10)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="-ml-1 h-7 px-1 text-xs text-accent hover:bg-accent/10"
                    aria-label={`Open the interview with ${view.participant || "an unnamed participant"}, ${(interview.date ?? "").slice(0, 10)}`}
                    onClick={() => onOpen(interview.id)}
                  >
                    Open the interview
                  </Button>
                </div>
                <CalendarLeaf date={(interview.date ?? "").slice(0, 10)} small />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
