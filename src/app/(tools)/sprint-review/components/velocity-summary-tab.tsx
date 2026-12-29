"use client";

/**
 * Tab 4 — Velocity Summary. Committed and completed points and say/do,
 * read from the sprint's stories; the typed fields are the labelled
 * fallback for a team without pointed stories (and for the draft). Then
 * what wasn't finished, and how far through its backlog the product is.
 */

import { useId, type ReactNode } from "react";
import { BarChart3, CircleDashed, Layers } from "lucide-react";
import { Gauge, type GaugeBand } from "@/components/ink/gauge";
import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { ChartFigure } from "@/components/shared/chart-card";
import { SectionCard } from "@/components/shared/section-card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { SIGNED, TICKED_OFF } from "@/lib/ink/drawings/options/sprint-review";
import { SAY_DO_GRADE_LABEL, completionPct, type SayDoGrade } from "@/lib/sprints/metrics";
import { storyPoints } from "@/lib/sprints/plan";
import { fmt } from "@/lib/charts/chart-text";
import { cn } from "@/lib/utils";
import type { SprintReview } from "@/lib/stores/workspace-types";
import { STORY_STATUS_LABEL } from "../markdown";
import {
  notDoneSummary,
  numbersChartText,
  pointsLabel,
  sourceNote,
  sprintOwnNumbers,
  type BacklogProgress,
  type ReviewNumbers,
} from "../numbers";
import type { ReviewSource } from "../types";
import { NumCell } from "./form-fields";

const GRADE_TONE: Record<SayDoGrade, string> = {
  met: "text-success",
  over: "text-info",
  close: "text-warning",
  missed: "text-danger",
};

/** Say/do's grades on a dial, at the limits `sayDoRatio` grades by. */
const SAY_DO_BANDS: readonly GaugeBand[] = [
  { to: 70, color: "var(--danger)" },
  { to: 90, color: "var(--warning)" },
  { to: 110, color: "var(--success)" },
  { to: 150, color: "var(--info)" },
];

type TypedKey = "committed" | "completed" | "totalBacklog" | "backlogDone";

const FIGURE_ART = "h-12 w-12 shrink-0";

const FIELD = "bg-surface-deep border-border text-text font-data focus:border-accent/50";

export function VelocitySummaryTab({
  source,
  numbers,
  backlog,
}: {
  source: ReviewSource;
  numbers: ReviewNumbers;
  /** All stories' points; null when the numbers don't come from stories. */
  backlog: BacklogProgress | null;
}) {
  const { doc, writer, facts, sprint } = source;
  const uid = useId();
  const chart = numbersChartText(numbers, sprint?.name);
  const typed = numbers.source !== "stories";

  // NumCell commits on every blur; tabbing through a field mustn't create
  // the review of a sprint that has none.
  const setTyped = (key: TypedKey, value: number) => {
    if (writer.read()[key] === value) return;
    writer.update((d) => ({ ...d, [key]: value }) as SprintReview);
  };

  const max = Math.max(numbers.committed, numbers.completed ?? 0);
  // A number that isn't recorded gets no bar: a "0" bar would claim it.
  const bars = [
    numbers.committed > 0 && {
      label: "Committed",
      value: numbers.committed,
      tone: "bg-accent/40",
    },
    numbers.completed !== null && {
      label: "Completed",
      value: numbers.completed,
      tone: "bg-accent",
    },
  ].filter((b): b is { label: string; value: number; tone: string } => Boolean(b));
  const backlogPct = backlog ? completionPct(backlog.done, backlog.total) : null;
  const releasePct = completionPct(doc.backlogDone, doc.totalBacklog);
  // What a blank typed field falls back to, shown as its placeholder.
  const own = sprintOwnNumbers(facts, sprint);
  const ownName = sprint && (own.committed !== null || own.completed !== null) ? sprint.name : null;

  return (
    <div className="space-y-6">
      <SectionCard title="Points" icon={BarChart3} contentClassName="space-y-4">
        <p className="text-xs text-sub">{sourceNote(numbers, sprint?.name)}</p>
        <div className="@container">
          <dl className="grid grid-cols-1 gap-3 @2xl:grid-cols-3">
            <Stat
              label="Committed"
              value={numbers.committed > 0 ? pointsLabel(numbers.committed) : "Not recorded"}
              picture={<InkArt drawing={SIGNED} still rich className={FIGURE_ART} />}
            />
            <Stat
              label="Completed"
              value={numbers.completed === null ? "Not recorded" : pointsLabel(numbers.completed)}
              picture={<InkArt drawing={TICKED_OFF} still rich className={FIGURE_ART} />}
            />
            <Stat
              label="Say/do"
              value={numbers.sayDo ? `${numbers.sayDo.pct}%` : "—"}
              note={numbers.sayDo ? SAY_DO_GRADE_LABEL[numbers.sayDo.grade] : undefined}
              tone={numbers.sayDo ? GRADE_TONE[numbers.sayDo.grade] : undefined}
              picture={
                <Gauge
                  value={numbers.sayDo ? numbers.sayDo.ratio * 100 : null}
                  max={150}
                  bands={SAY_DO_BANDS}
                  className="h-14"
                />
              }
              room="pr-[7.5rem]"
            />
          </dl>
        </div>
        {max > 0 && (
          <ChartFigure
            label="Committed and completed points"
            summary={chart.summary}
            table={chart.table}
          >
            {/* One grid for the rows: with one each, the wider number took room from
                its own bar, and the two bars were drawn to different scales. */}
            <ul className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-3 text-xs">
              {bars.map((b) => (
                <li key={b.label} className="contents">
                  <span className="text-text">{b.label}</span>
                  <span className="relative">
                    <span className="meter">
                      <span
                        className={cn("meter-fill", b.tone)}
                        style={{ width: `${Math.round((b.value / max) * 100)}%` }}
                      />
                    </span>
                    {b.label === "Completed" && numbers.committed > 0 && (
                      <PoleFlag
                        className="absolute bottom-0"
                        style={{ left: `calc(${(numbers.committed / max) * 100}% - 2.5px)` }}
                      />
                    )}
                  </span>
                  <span className="pl-2 text-right font-mono text-text">{fmt(b.value)}</span>
                </li>
              ))}
            </ul>
          </ChartFigure>
        )}
        {numbers.storyCount > 0 && (
          <p className="text-sm text-text">
            {numbers.doneCount} of {numbers.storyCount}{" "}
            {numbers.storyCount === 1 ? "story" : "stories"} done.
            {facts && facts.unestimatedDone > 0 && (
              <span className="text-sub">
                {" "}
                {facts.unestimatedDone} done{" "}
                {facts.unestimatedDone === 1 ? "story has" : "stories have"} no points, so{" "}
                {facts.unestimatedDone === 1 ? "it counts" : "they count"} 0.
              </span>
            )}
          </p>
        )}
      </SectionCard>

      {typed && (
        <SectionCard
          title={sprint ? "Typed numbers" : "Sprint velocity"}
          icon={BarChart3}
          contentClassName="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <p className="text-xs text-sub sm:col-span-2">
            {ownName
              ? `Leave a field blank to use ${ownName}'s own number.`
              : "Leave a field blank while it isn't recorded."}
          </p>
          <NumberField
            id={`${uid}-committed`}
            label="Committed points"
            value={doc.committed}
            placeholder={own.committed !== null ? fmt(own.committed) : "Not recorded"}
            onCommit={(v) => setTyped("committed", v)}
          />
          <NumberField
            id={`${uid}-completed`}
            label="Completed points"
            value={doc.completed}
            placeholder={own.completed !== null ? fmt(own.completed) : "Not recorded"}
            onCommit={(v) => setTyped("completed", v)}
          />
        </SectionCard>
      )}

      {facts && facts.notDone.length > 0 && (
        <SectionCard
          title={`Not done: ${notDoneSummary(facts.notDone)}`}
          icon={CircleDashed}
          iconClassName="text-warning"
        >
          <ul className="divide-y divide-border" aria-label="Stories not done">
            {facts.notDone.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="min-w-0 flex-1 basis-48 break-words text-sm text-text">
                  {s.title}
                </span>
                <span className="text-xs text-sub">{STORY_STATUS_LABEL[s.status] ?? s.status}</span>
                <span className="font-data text-xs text-sub">
                  {typeof s.points === "number" ? pointsLabel(storyPoints(s)) : "Not estimated"}
                </span>
              </li>
            ))}
          </ul>
          {sprint?.status === "active" && (
            <p className="mt-2 text-xs text-sub">
              Close the sprint from the Sprint Cockpit to carry these over to the next sprint or
              back to the backlog.
            </p>
          )}
        </SectionCard>
      )}

      {backlog && backlog.total > 0 ? (
        <SectionCard title="Product backlog" icon={Layers} iconClassName="text-accent-green">
          <p className="mb-2 text-sm text-text">
            {fmt(backlog.done)} of {fmt(backlog.total)} points done across all stories
            {backlogPct !== null && ` (${backlogPct}%)`}.
          </p>
          <Progress value={backlogPct ?? 0} aria-label="Product backlog done" />
        </SectionCard>
      ) : (
        typed && (
          <SectionCard
            title="Release progress"
            icon={Layers}
            iconClassName="text-accent-green"
            contentClassName="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <NumberField
                id={`${uid}-total`}
                label="Total backlog points"
                value={doc.totalBacklog}
                placeholder="Not recorded"
                onCommit={(v) => setTyped("totalBacklog", v)}
              />
              <NumberField
                id={`${uid}-done`}
                label="Done to date"
                value={doc.backlogDone}
                placeholder="Not recorded"
                onCommit={(v) => setTyped("backlogDone", v)}
              />
            </div>
            {releasePct !== null && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-sub">
                  <span>Release progress</span>
                  <span className="font-data font-bold text-text">{releasePct}%</span>
                </div>
                <Progress value={releasePct} aria-label="Release progress" />
              </div>
            )}
          </SectionCard>
        )
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  note,
  tone,
  picture,
  room = "pr-[4.25rem]",
}: {
  label: string;
  value: string;
  note?: string;
  tone?: string;
  /** What the figure counts, drawn; it stands at the right. */
  picture: ReactNode;
  /** The padding that keeps the words clear of it. */
  room?: string;
}) {
  return (
    <div className={cn("taped rounded-lg border border-border bg-card p-3", room)}>
      <dt className="text-xs text-sub">
        {label}
        <span className="absolute right-3 top-1/2 -translate-y-1/2">{picture}</span>
      </dt>
      <dd className={cn("font-data text-lg font-semibold text-text", tone)}>{value}</dd>
      {note && <dd className="text-xs text-sub">{note}</dd>}
    </div>
  );
}

/** A typed number: blank (with what it falls back to) while it's 0, i.e. not filled in. */
function NumberField({
  id,
  label,
  value,
  placeholder,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  placeholder: string;
  onCommit: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-sub">
        {label}
      </Label>
      <NumCell
        id={id}
        value={value}
        onCommit={onCommit}
        min={0}
        zeroAsBlank
        placeholder={placeholder}
        className={FIELD}
      />
    </div>
  );
}
