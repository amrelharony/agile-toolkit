"use client";

/**
 * Past retros, under the format picker: each finished board's date, format
 * and action items, newest first and open. Checking last time's actions is
 * how a retro should start.
 *
 * Up to two years of them are kept (RETRO_ARCHIVE_LIMIT), so the list shows
 * the latest few and keeps the rest behind "Show all": the page stays short
 * for the retro about to start, and nothing is hidden for good.
 *
 * An overall retro across teams carries an "Overall" chip: it is several
 * teams' retro, not one of this team's sprints.
 */

import { useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { CalendarLeaf, leafOf } from "@/components/ink/calendar-leaf";
import { InkArt } from "@/components/ink/ink-art";
import { formatPicture } from "@/components/retro/retro-formats/format-art";
import { placeOnEmptiedPage } from "@/components/tool-frame/after-clear-example";
import { Button } from "@/components/ui/button";
import { isOverallRetro } from "@/lib/retro/overall-format";
import type { RetroBoard } from "@/lib/stores/workspace-types";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { retroActionItems } from "../archive";
import { ActionFlag } from "./retro-art";

/** Past retros listed before "Show all": a quarter of two-week sprints, and a few more. */
export const PAST_RETROS_SHOWN = 8;

function formatRetroDate(iso: string | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Unknown date";
}

/** The day a retro was closed, torn off the calendar; a blank leaf when nobody knows it. */
function RetroLeaf({ date }: { date: string | undefined }) {
  if (date && leafOf(date)) return <CalendarLeaf date={date} />;
  return (
    <svg
      viewBox="0 0 48 56"
      className="h-14 w-12 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-leaf="blank"
    >
      <path
        className="ink-rule ink-tone-sub"
        d="M3 8Q3 4.4 6.4 4.4L42 4Q45.4 4.4 45.4 7.6L45.2 51.4L3.2 51.6Z"
        strokeWidth={1.6}
        strokeDasharray="4 3.6"
      />
    </svg>
  );
}

export function PastRetros({
  retros,
  onDelete,
  sprintNames,
}: {
  retros: RetroBoard[];
  onDelete: (retro: RetroBoard) => void;
  /** Sprint id → name, to say which sprint each retro looked back on. */
  sprintNames?: ReadonlyMap<string, string>;
}) {
  const [all, setAll] = useState(false);
  if (retros.length === 0) return null;
  const shown = all ? retros : retros.slice(0, PAST_RETROS_SHOWN);
  const more = retros.length - PAST_RETROS_SHOWN;

  return (
    <section aria-labelledby="past-retros-heading" className="space-y-3">
      <h2 id="past-retros-heading" className="text-lg font-display font-bold text-text">
        Past retros
      </h2>
      <ul id="past-retros-list" className="space-y-3">
        {shown.map((retro, i) => {
          const actions = retroActionItems(retro);
          const date = formatRetroDate(retro.archivedAt);
          const sprint = retro.sprintId ? sprintNames?.get(retro.sprintId) : undefined;
          return (
            <li key={retro.id} className="relative flex items-start gap-3">
              {i < shown.length - 1 && (
                // On to the retro before it, whatever is open between the two.
                <span
                  className="absolute -bottom-3 left-6 top-14 border-l-[1.5px] border-text"
                  aria-hidden="true"
                />
              )}
              <RetroLeaf date={retro.archivedAt} />
              <details
                open={i === 0}
                className="group min-w-0 flex-1 rounded-lg border border-border bg-card"
              >
                {/* A deleted retro's focus goes to the next one's line (its Delete is folded away). */}
                <summary
                  data-remove-row=""
                  className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-1.5 text-sm [&::-webkit-details-marker]:hidden"
                >
                  <InkArt
                    drawing={formatPicture(retro.format)}
                    still
                    className="hidden h-11 w-11 shrink-0 sm:block"
                  />
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-medium text-text">{date}</span>
                    {isOverallRetro(retro) && (
                      <span className="shrink-0 rounded-md border border-border bg-cardH px-1.5 py-0.5 text-xs font-semibold text-sub">
                        Overall
                      </span>
                    )}
                    <span className="min-w-0 text-sub">
                      {sprint ? `· ${sprint} ` : ""}· {retro.format.name} · {retro.cards.length}{" "}
                      card
                      {retro.cards.length !== 1 ? "s" : ""} · {actions.length} action
                      {actions.length !== 1 ? "s" : ""}
                    </span>
                  </span>
                  <ChevronDown
                    className="ml-auto h-4 w-4 shrink-0 text-sub transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="border-t border-border px-4 py-3 text-sm">
                  {actions.length > 0 ? (
                    <>
                      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-sub">
                        {i === 0 ? "Actions to check in on" : "Actions"}
                      </h3>
                      <ul className="space-y-1 text-text">
                        {actions.map((a) => (
                          <li key={a.id} className="flex items-start gap-2">
                            <ActionFlag on />
                            <span className="min-w-0 break-words">
                              {a.text}
                              {a.assignee && <span className="text-sub"> — {a.assignee}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="text-sub">No action items were recorded.</p>
                  )}
                  <button
                    type="button"
                    onClick={(e) =>
                      removeFocusedRow(e.currentTarget, () => onDelete(retro), placeOnEmptiedPage)
                    }
                    aria-label={`Delete the ${date} retro`}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-sub hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {/* One button that stays where it is, so the keyboard keeps its place. */}
      {more > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={all}
          aria-controls="past-retros-list"
          onClick={() => setAll((v) => !v)}
        >
          {all
            ? `Show the latest ${PAST_RETROS_SHOWN} only`
            : `Show all ${retros.length} past retros`}
        </Button>
      )}
    </section>
  );
}
