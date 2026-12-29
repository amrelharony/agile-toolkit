"use client";

/**
 * Work mix: one stacked bar per sprint or week (Feature, Defect, Debt, Risk,
 * Not sorted), a striped strip under the guessed part of each kind, and each
 * bar's split said in words under it, so colour is never the only cue. A table holds the
 * same numbers. Below: the target mix, its form, and the gaps to it.
 */

import { useState } from "react";
import { ChartColumnStacked, Pencil } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { WORK_TYPE_LABEL, type TargetSplit } from "@/lib/flow/work-types";
import { gapLabel, type FlowInsights } from "@/lib/flow/distribution";
import { SlideX } from "@/components/shared/slide-x";
import { cn } from "@/lib/utils";
import { SEGMENT_LABEL, SEGMENT_SWATCH, splitWords, type SegmentKey } from "../model";
import { GAP_SHOWN, GapMeter, GuessStrip, KindMark, MixBar } from "./mix-art";
import { TargetForm } from "./target-form";

const LEGEND: SegmentKey[] = ["feature", "defect", "debt", "risk", "unsorted"];

export function MixSection({
  x,
  onSaveTarget,
}: {
  x: FlowInsights;
  onSaveTarget: (split: TargetSplit | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const unit = x.board === "sprint" ? "Sprint" : "Week";
  const shown = [...x.periods].reverse();

  return (
    <SectionCard title="Work mix" icon={ChartColumnStacked} contentClassName="space-y-4">
      <ul aria-label="Kinds of work in the bars" className="flex flex-wrap gap-x-4 gap-y-1">
        {LEGEND.map((k) => (
          <li key={k} className="flex items-center gap-1.5 text-xs text-sub">
            <span className="flex flex-col items-center gap-0.5" aria-hidden="true">
              <KindMark kind={k} />
              <span
                className={cn(
                  "h-1.5 w-7 rounded-sm print:[print-color-adjust:exact]",
                  SEGMENT_SWATCH[k]
                )}
              />
            </span>
            {SEGMENT_LABEL[k]}
          </li>
        ))}
        <li className="flex items-center gap-1.5 text-xs text-sub">
          <span aria-hidden="true">
            <GuessStrip className="w-7" />
          </span>
          Striped: a guess, not set by hand
        </li>
      </ul>

      {shown.length === 0 ? (
        <p className="text-sm text-sub">Nothing finished in this window yet.</p>
      ) : (
        <ul className="space-y-3" aria-label={`Work mix per ${unit.toLowerCase()}, newest first`}>
          {shown.map((p) => (
            <li key={p.id} className="space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                <span className="min-w-0 font-medium text-text">{p.label}</span>
                <span className="font-data text-xs text-sub">
                  {p.finished} finished
                  {p.failurePct !== null ? ` · ${p.failurePct}% repeat work` : ""}
                </span>
              </div>
              {p.finished > 0 ? (
                <MixBar period={p} />
              ) : (
                <div
                  className="h-4 w-full rounded border border-dashed border-border"
                  aria-hidden="true"
                />
              )}
              <p className="text-xs text-sub">{splitWords(p)}</p>
            </li>
          ))}
        </ul>
      )}

      {x.periods.length > 0 && (
        <SlideX className="relative rounded-lg border border-border">
          <table className="w-full min-w-[32rem] text-sm">
            <caption className="sr-only">Finished work by kind, per {unit.toLowerCase()}</caption>
            <thead>
              <tr className="border-b border-border bg-surface-deep text-xs uppercase tracking-wider text-sub">
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {unit}
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Finished
                </th>
                {(["feature", "defect", "debt", "risk"] as const).map((t) => (
                  <th key={t} scope="col" className="px-2 py-2 text-right font-medium">
                    {WORK_TYPE_LABEL[t]}
                  </th>
                ))}
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Not sorted
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Repeat work
                </th>
              </tr>
            </thead>
            <tbody>
              {x.periods.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-normal text-text">
                    {/* A link for a name wraps, so its numbers stay beside it. */}
                    <span className="inline-block max-w-[14rem]">{p.label}</span>
                  </th>
                  <td className="px-2 py-2 text-right font-data">{p.finished}</td>
                  {(["feature", "defect", "debt", "risk"] as const).map((t) => (
                    <td key={t} className="px-2 py-2 text-right font-data">
                      {p.counts[t]}
                    </td>
                  ))}
                  <td className="px-2 py-2 text-right font-data">{p.unsorted}</td>
                  <td className="px-3 py-2 text-right font-data">
                    {p.failurePct === null ? "—" : `${p.failurePct}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SlideX>
      )}

      <div className="space-y-2 rounded-lg border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text">Target mix</h3>
          {!editing && (
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />
              {x.target ? "Change the target" : "Set a target"}
            </Button>
          )}
        </div>
        {editing ? (
          <TargetForm
            target={x.target}
            onSave={(split) => {
              onSaveTarget(split);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : x.target ? (
          <>
            <p className="text-sm text-text">
              {(["feature", "defect", "debt", "risk"] as const)
                .map((t) => `${WORK_TYPE_LABEL[t]} ${x.target?.[t]}%`)
                .join(" · ")}
            </p>
            <div className="@container">
              <ul className="grid gap-x-6 gap-y-3 @xl:grid-cols-2" aria-label="Against the target">
                {x.gaps.map((g) => (
                  <li key={g.type} className="flex items-start gap-2.5 text-xs">
                    <KindMark kind={g.type} className="h-9 w-9" />
                    <div className="min-w-0 flex-1">
                      <p
                        className={
                          g.gap !== null && Math.abs(g.gap) >= GAP_SHOWN
                            ? "font-medium text-warning"
                            : "text-sub"
                        }
                      >
                        {gapLabel(g)}
                      </p>
                      <GapMeter gap={g} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-sub">
              Shares of the sorted work in the window; items not sorted yet are left out.
              Kanban&apos;s Definition of Workflow shows the same target.
            </p>
          </>
        ) : (
          <p className="text-sm text-sub">
            No target yet. Agree one with the Product Owner: four numbers that add up to 100.
          </p>
        )}
      </div>
    </SectionCard>
  );
}
