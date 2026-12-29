"use client";

/**
 * "Runs" (P3.8 a2): the workshop runs kept so far, newest first, each with
 * its title, format, day, status (Done or In progress) and the example tag,
 * and Open and Delete.
 * Shown once there is one. It reads only the runs' heads (lib/liberating-
 * structures/run-head), so the capture formats never ride on the page's
 * first load.
 */

import { forwardRef } from "react";
import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { InkArt } from "@/components/ink/ink-art";
import { STRUCTURE_ART } from "@/lib/ink/drawings/options/liberating-structures";
import { lsStructure } from "@/lib/liberating-structures/catalog";
import type { WorkshopRunHead } from "@/lib/liberating-structures/run-head";
import { isExampleId } from "@/lib/utils/example-id";

/** "16 Nov 2026" for a YYYY-MM-DD day. */
export function headDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
  );
}

export const RunsList = forwardRef<
  HTMLHeadingElement,
  {
    heads: readonly WorkshopRunHead[];
    /** The run open on the page, marked as the current one. */
    openId: string | null;
    onOpen: (id: string) => void;
    onDelete: (head: WorkshopRunHead) => void;
    /** Each run's Open button, by id, for focus after a delete. */
    openRef: (id: string) => (el: HTMLButtonElement | null) => void;
  }
>(function RunsList({ heads, openId, onOpen, onDelete, openRef }, headingRef) {
  return (
    <section className="mb-6" aria-labelledby="ls-runs-heading">
      <h2
        id="ls-runs-heading"
        ref={headingRef}
        tabIndex={-1}
        className="mb-2 rounded-sm text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Runs ({heads.length})
      </h2>
      <ul className="space-y-1.5">
        {heads.map((h) => {
          const name = lsStructure(h.structureId)?.name ?? h.structureId;
          const current = h.id === openId;
          // Two runs can share a title: the format and day tell their buttons apart.
          const which = [name, h.date ? headDay(h.date) : ""].filter(Boolean).join(", ");
          // One run of text, each dot held to the word before it, so a wrapped line never
          // starts with "·". "In progress", not "Open": Open is the row's button.
          const meta = [
            name,
            h.date ? headDay(h.date) : "",
            h.status === "done" ? "Done" : "In progress",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li
              key={h.id}
              className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2"
              aria-current={current ? "true" : undefined}
            >
              {STRUCTURE_ART[h.structureId] && (
                <InkArt
                  drawing={STRUCTURE_ART[h.structureId]}
                  still
                  className="ink-slot h-9 w-9 shrink-0"
                />
              )}
              <div className="min-w-0 flex-1 basis-48">
                <p className="break-words text-sm font-medium text-text">{h.title}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-sub">
                  <span className="min-w-0">{meta}</span>
                  {isExampleId(h.id) && (
                    <Badge variant="outline" className="text-xs">
                      Example
                    </Badge>
                  )}
                  {current && (
                    <Badge variant="outline" className="border-accent/40 text-xs text-accent">
                      Showing
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  ref={openRef(h.id)}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Open “${h.title}”, ${which}`}
                  onClick={() => onOpen(h.id)}
                >
                  Open
                </Button>
                <IconButton
                  label={`Delete the run “${h.title}”, ${which}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  variant="danger-ghost"
                  onClick={() => onDelete(h)}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
