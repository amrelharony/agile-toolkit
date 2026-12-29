"use client";

/**
 * The Release Planner's "count items" mode: how many items are left, the
 * weekly throughput the forecast replays, the answers (when N items are
 * done, how many land by the target date), and the cut line through an
 * ordered list of features. The plan comes in ready (./throughput); these
 * components show it and hand edits back.
 */

import { useEffect, useId, useRef, useState, type Ref } from "react";
import Link from "@/components/motion/transition-link";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Gauge,
  Layers,
  ListOrdered,
  Plus,
  Trash2,
} from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { TickBox } from "@/components/ink/tick-box";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { coverageText } from "@/lib/analytics/min-sample";
import { fmt, plural } from "@/lib/charts/chart-text";
import { formatDay } from "@/lib/sprints/release-forecast";
import {
  FEATURES_MAX,
  MAX_WEEKS,
  THROUGHPUT_ITERATIONS,
  THROUGHPUT_WINDOWS,
  averagePerWeek,
  cappedWeeksNote,
  perWeekText,
  validateWeeklyCounts,
  type ThroughputWindow,
} from "@/lib/sprints/throughput-forecast";
import {
  COIN,
  ITEM_CARDS,
  POINTS_CARD,
  PROMISE,
  TARGET_DAY,
  UMBRELLA,
} from "@/lib/ink/drawings/options/release-planner";
import type { InkDrawing } from "@/lib/ink/types";
import type { Epic } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { FinishTable } from "./finish-table";
import { itemRows, amountText, thresholdText } from "./finish-evidence";
import { daysOffLine } from "./describe";
import { NumberField, inputCls } from "./inputs";
import { signedPct } from "./plan";
import { BarSign, InkScissors, PastColumns } from "./planner-art";
import type { BacklogScope } from "./scope-source";
import type { ReleasePlannerConfig } from "./store";
import {
  EMPTY_FEATURE_DRAFT,
  ITEMS_SOURCE_LABEL,
  THROUGHPUT_SOURCE_LABEL,
  chanceText,
  itemsVerdict,
  sampleLine,
  validateFeatureDraft,
  isUnknown,
  itemsText,
  type FeatureDraft,
  type FeatureRow,
  type ForecastMode,
  type ItemsPlan,
  type ItemsSource,
  type ReleaseFeature,
  type ThroughputSample,
  type ThroughputSource,
} from "./throughput";
import { validateItemCount, validateScopeChange } from "./validate";

const linkCls = "text-accent underline-offset-2 hover:underline";

const modeOption = (value: ForecastMode, name: string, art: InkDrawing) => ({
  value,
  ariaLabel: name,
  label: (
    <span className="inline-flex items-center gap-1.5">
      <InkArt drawing={art} still className="h-[1.625rem] w-[1.625rem]" />
      {name}
    </span>
  ),
});
const MODE_OPTIONS = [
  modeOption("points", "Story points", POINTS_CARD),
  modeOption("items", "Item count", ITEM_CARDS),
];

/** "Forecast by": story points (velocity) or items (throughput), under a visible caption. */
export function ModeSwitch({
  mode,
  onMode,
}: {
  mode: ForecastMode;
  onMode: (mode: ForecastMode) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-forecast-by>
      {/* The group's own name says the same to a screen reader. */}
      <span aria-hidden="true" className="text-xs font-medium text-sub">
        Forecast by
      </span>
      <ToggleGroup<ForecastMode>
        label="Forecast by"
        size="sm"
        value={mode}
        onValueChange={onMode}
        options={MODE_OPTIONS}
      />
    </div>
  );
}

/* ── Inputs ─────────────────────────────────────────────────────────── */

export function ItemsCard({
  headingRef,
  config,
  source,
  backlog,
  toWrite,
  onSource,
  onQuiet,
  onCommit,
}: {
  headingRef: Ref<HTMLSpanElement>;
  config: ReleasePlannerConfig;
  source: ItemsSource;
  backlog: BacklogScope;
  /** Stories the epics on the cut line are sized for and nobody has written yet. */
  toWrite: number;
  onSource: (v: ItemsSource) => void;
  onQuiet: (updates: Partial<ReleasePlannerConfig>) => void;
  onCommit: (updates: Partial<ReleasePlannerConfig>) => void;
}) {
  return (
    <SectionCard
      title={
        <span ref={headingRef} tabIndex={-1} className="outline-none">
          Items left
        </span>
      }
      icon={Layers}
    >
      <div className="space-y-4">
        <ToggleGroup<ItemsSource>
          label="Where the item count comes from"
          size="sm"
          value={source}
          onValueChange={onSource}
          options={(["backlog", "typed"] as const).map((v) => ({
            value: v,
            label: ITEMS_SOURCE_LABEL[v],
          }))}
        />
        {source === "backlog" ? (
          backlog.stories + toWrite === 0 ? (
            <p className="text-sm text-sub">
              No open stories yet. Add them in{" "}
              <Link href="/sprint-planning" className={linkCls}>
                Sprint Planning
              </Link>
              , or type a number.
            </p>
          ) : (
            <p className="text-sm text-sub">
              <span className="font-data text-base text-text">
                {plural(backlog.stories, "open story", "open stories")}
              </span>
              {toWrite > 0 && ` and ${fmt(toWrite)} the epics below still have to be split into`},
              counted whatever their size: an item forecast trusts stories to be about the same
              size.
            </p>
          )
        ) : (
          <NumberField
            label="Items left to finish"
            suffix="items"
            value={config.itemsCount ?? null}
            placeholder="e.g. 40"
            validate={validateItemCount}
            onChange={(v) => onQuiet({ itemsCount: v ?? undefined })}
            onCommit={(v) => onCommit({ itemsCount: v ?? undefined })}
          />
        )}
        <NumberField
          label="Expected scope change"
          suffix="%"
          value={config.scopeChangePct}
          placeholder="0"
          allowNegative
          validate={validateScopeChange}
          onChange={(v) => onQuiet({ scopeChangePct: v })}
          onCommit={(v) => onCommit({ scopeChangePct: v })}
          hint="Items get split and new ones turn up: compare how many a finished release had at the start and at the end. Blank counts none."
        />
      </div>
    </SectionCard>
  );
}

/** The typed weekly counts: only a valid list is saved. */
function CountsField({
  value,
  hint,
  onChange,
  onCommit,
}: {
  value: string;
  hint: string;
  onChange: (value: string) => void;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [synced, setSynced] = useState(value);
  // Follow an outside change (Reset, the example, Undo).
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
    setError(null);
  }
  const check = (raw: string) => {
    const message = validateWeeklyCounts(raw);
    setError(message);
    return message === null;
  };
  return (
    <Field label="Items finished per week, oldest first" hint={hint} error={error ?? undefined}>
      {(props) => (
        <textarea
          {...props}
          value={draft}
          rows={3}
          placeholder="e.g. 4, 6, 3, 0, 5"
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (check(raw)) {
              setSynced(raw);
              onChange(raw);
            }
          }}
          onBlur={() => {
            if (check(draft)) {
              setSynced(draft);
              onCommit(draft);
            }
          }}
          className="w-full resize-none rounded-md border border-border bg-surface-deep px-3 py-2 font-data text-sm text-text focus:border-accent/50 focus:outline-none focus:ring-1 focus:ring-accent/20"
        />
      )}
    </Field>
  );
}

export function ThroughputCard({
  config,
  sample,
  finished,
  onSource,
  onWindow,
  onQuiet,
  onCommit,
}: {
  config: ReleasePlannerConfig;
  /** The weekly counts as typed or read now (the forecast may wait for a pause in the typing). */
  sample: ThroughputSample;
  /** Finished items on each board, for the source buttons' counts. */
  finished: { stories: number; cards: number };
  onSource: (v: ThroughputSource) => void;
  onWindow: (v: ThroughputWindow) => void;
  onQuiet: (updates: Partial<ReleasePlannerConfig>) => void;
  onCommit: (updates: Partial<ReleasePlannerConfig>) => void;
}) {
  const windowId = useId();
  const average = averagePerWeek(sample.values);
  const columns = sample.values.length > 0 && (
    <PastColumns values={sample.values} average={average} over={sample.values.length} />
  );
  return (
    <SectionCard title="Throughput" icon={Gauge}>
      <div className="space-y-4">
        <ToggleGroup<ThroughputSource>
          label="Where the weekly counts come from"
          size="sm"
          value={sample.source}
          onValueChange={onSource}
          options={(["stories", "cards", "typed"] as const).map((v) => ({
            value: v,
            label: THROUGHPUT_SOURCE_LABEL[v],
          }))}
        />
        {sample.source === "typed" ? (
          <CountsField
            value={config.throughputInput ?? ""}
            onChange={(v) => onQuiet({ throughputInput: v })}
            onCommit={(v) => onCommit({ throughputInput: v })}
            hint={
              sample.values.length === 0
                ? "Commas, spaces or one per line. A week with nothing finished counts as 0."
                : `${plural(sample.values.length, "week")}${
                    average === null ? "" : `, about ${perWeekText(average)}`
                  }.`
            }
          />
        ) : null}
        {sample.source === "typed" && columns}
        {sample.source !== "typed" && (
          <div className="space-y-2 text-sm text-sub">
            {sample.values.length === 0 ? (
              <p>
                Nothing finished on the {THROUGHPUT_SOURCE_LABEL[sample.source]} before this week
                yet. Items count once they reach Done on the{" "}
                <Link href="/kanban" className={linkCls}>
                  board
                </Link>
                , or type the counts.
              </p>
            ) : (
              <>
                <p>
                  {sampleLine(sample)}, oldest first:{" "}
                  <span className="font-data text-text">{sample.values.join(", ")}</span>
                </p>
                {columns}
                {average !== null && <p>About {perWeekText(average)}.</p>}
              </>
            )}
            <p className="text-xs">
              Finished so far: {plural(finished.stories, "story", "stories")} on the Sprint board,{" "}
              {plural(finished.cards, "card")} on the Flow board. The week in progress counts once
              it ends; one the team mostly had off doesn&apos;t.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={windowId} className="text-sm text-text">
                Weeks of history
              </label>
              <select
                id={windowId}
                value={sample.window}
                onChange={(e) => onWindow(Number(e.target.value) as ThroughputWindow)}
                className={cn(inputCls, "h-11 rounded-md border px-2 text-sm pointer-fine:md:h-9")}
              >
                {THROUGHPUT_WINDOWS.map((w) => (
                  <option key={w} value={w}>
                    The last {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>
    </SectionCard>
  );
}

/* ── Results ────────────────────────────────────────────────────────── */

/** Runs per week count as bars, with the P85 bar marked; read as one sentence. */
function WeeksHistogram({
  histogram,
  p50,
  p85,
  target,
}: {
  histogram: { weeks: number; count: number }[];
  p50: number | null;
  p85: number | null;
  /** The whole weeks up to the target date, for its flag; the tiles say the date and the chance. */
  target: number | null;
}) {
  if (histogram.length === 0) return null;
  const max = Math.max(...histogram.map((h) => h.count));
  const first = histogram[0].weeks;
  const last = histogram[histogram.length - 1].weeks;
  const label = `Weeks needed across ${THROUGHPUT_ITERATIONS.toLocaleString("en-US")} runs: from ${plural(
    first,
    "week"
  )} to ${plural(last, "week")}${p50 !== null ? `, P50 within ${plural(p50, "week")}` : ""}${
    p85 !== null ? `, P85 within ${plural(p85, "week")}` : ""
  }.`;
  return (
    <figure className="space-y-1">
      <div
        role="img"
        aria-label={label}
        className="mt-7 flex h-28 items-end gap-px border-b-2 border-text print:[print-color-adjust:exact]"
        data-weeks-histogram
      >
        {histogram.map((h) => {
          const signs = [h.weeks === p50 && "P50", h.weeks === p85 && "P85"].filter(Boolean);
          return (
            <div
              key={h.weeks}
              className={cn(
                "relative min-w-0 flex-1 rounded-t-[4px] border-x border-t",
                h.weeks === p85 ? "border-text bg-accent" : "border-accent bg-accent/25"
              )}
              style={{ height: `${Math.max(2, (h.count / max) * 100)}%` }}
            >
              {(signs.length > 0 || h.weeks === target) && (
                <BarSign flag={h.weeks === target}>{signs.join(" · ")}</BarSign>
              )}
            </div>
          );
        })}
      </div>
      <figcaption className="flex justify-between text-xs text-sub">
        <span>{plural(first, "week")}</span>
        <span>The solid bar is the 85% line</span>
        <span>{plural(last, "week")}</span>
      </figcaption>
    </figure>
  );
}

export function ItemsResults({ plan, plotRef }: { plan: ItemsPlan; plotRef: Ref<HTMLDivElement> }) {
  const headingId = useId();
  const f = plan.forecast;
  const when = f.when;
  const how = f.howMany;
  const rows = when ? itemRows(when, how, plan.target) : [];
  const typed = plan.sample.source === "typed";
  const coverage = coverageText(f.weeksUsed, ["week", "weeks"]);
  const daysOff = daysOffLine(f.daysOff);
  return (
    <SectionCard title="Forecast" icon={Calendar} titleSize="lg">
      <div className="space-y-5" ref={plotRef}>
        {!f.enough && f.notEnough === "few-weeks" ? (
          <NotEnoughData
            have={f.weeksUsed}
            need="forecast"
            unit={["week of throughput", "weeks of throughput"]}
            action={typed ? "Type" : "Finish work over"}
            what="an item forecast"
            amr
          />
        ) : (
          <p className="text-sm font-medium text-text" data-testid="items-verdict">
            {itemsVerdict(plan)}
          </p>
        )}

        {when && (
          <section aria-labelledby={`${headingId}-when`} className="space-y-3">
            <h3 id={`${headingId}-when`} className="text-sm font-semibold text-text">
              When will {itemsText(plan)} be done?
            </h3>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {rows
                .filter((r) => r.thresholds.length)
                .map((r) => {
                  const primary = r.thresholds.includes(85);
                  const label =
                    r.thresholds.length > 1
                      ? thresholdText({ ...r, target: false })
                      : primary
                        ? "Commit (P85)"
                        : r.thresholds[0] === 50
                          ? "Coin flip (P50)"
                          : "P95";
                  return (
                    <StatCard
                      key={label}
                      variant="compact"
                      label={label}
                      art={primary ? PROMISE : r.thresholds[0] === 50 ? COIN : UMBRELLA}
                      value={r.date ? formatDay(r.date) : "—"}
                      hint={r.periods === null ? "Beyond ten years" : plural(r.periods, "week")}
                      tone={primary ? "success" : "default"}
                    />
                  );
                })}
              <StatCard
                variant="compact"
                label="By the target"
                art={TARGET_DAY}
                value={when.chance === null ? "—" : chanceText(when.chance)}
                hint={
                  plan.target
                    ? rows.some((r) => r.target && r.thresholds.length)
                      ? "Same date as " +
                        thresholdText({ ...rows.find((r) => r.target)!, target: false })
                      : formatDay(plan.target)
                    : "Set a target date"
                }
                tone={when.chance !== null && when.chance < 0.5 ? "warning" : "default"}
              />
            </div>
            <FinishTable rows={rows} unit="Weeks" />
            {coverage && <p className="text-xs text-sub">{coverage}</p>}
            {!plan.changePct && (
              <p className="text-xs text-sub">
                No new or split items are counted. To allow for some, set an Expected scope change.
              </p>
            )}
            {when.unfinished > 0 && (
              <p className="text-xs text-sub">
                {plural(when.unfinished, "run")} didn&apos;t finish within {MAX_WEEKS} weeks.
              </p>
            )}
            <WeeksHistogram
              histogram={when.histogram}
              p50={when.weeks.p50}
              p85={when.weeks.p85}
              target={how?.weeks ?? null}
            />
          </section>
        )}

        {how && (
          <section
            aria-labelledby={`${headingId}-how`}
            className="space-y-3 print:break-inside-avoid"
          >
            <h3 id={`${headingId}-how`} className="text-sm font-semibold text-text">
              How many items by {formatDay(how.target)}?
            </h3>
            <p className="text-xs text-sub">
              {plural(how.weeks, "whole week")} from the start.
              {how.cappedAt !== undefined && ` ${cappedWeeksNote(how.cappedAt)}`}
            </p>
            {/* Two across on a phone, like the When cards above (three across
                left about 63 px a card, and "120 items" ran over the edge). */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-how-many>
              <StatCard
                variant="compact"
                label="Coin flip (P50)"
                art={COIN}
                value={fmt(how.p50, 0)}
                hint={amountText(how, how.p50)}
                unit="items"
              />
              <StatCard
                variant="compact"
                label="Commit (P85)"
                art={PROMISE}
                value={fmt(how.p85, 0)}
                hint={amountText(how, how.p85)}
                unit="items"
                tone="success"
              />
              <StatCard
                variant="compact"
                label="P95 threshold"
                art={UMBRELLA}
                value={fmt(how.p95, 0)}
                hint={amountText(how, how.p95)}
                unit="items"
              />
            </div>
          </section>
        )}

        {daysOff && <p className="text-xs text-sub">{daysOff}</p>}

        {f.enough && !when && !how && (
          <p className="text-sm text-sub">
            Set the items left, or a target date under Dates, to see when they&apos;re done or how
            many fit.
          </p>
        )}
      </div>
    </SectionCard>
  );
}

/* ── The cut line ───────────────────────────────────────────────────── */

/**
 * Put focus back on a row's control after a move or a removal re-renders
 * the list: the control pressed moved (React re-inserts the row) or is gone,
 * and focus would drop to the top of the page. The caller names where focus
 * goes, as `data-focus-key` values under `root`, in order of preference;
 * after the next render the first one that is there and enabled gets it.
 */
function useFocusAfter(root: { current: HTMLElement | null }): (...keys: string[]) => void {
  const pending = useRef<string[] | null>(null);
  // No deps on purpose: whichever render follows the action shows the target.
  useEffect(() => {
    const keys = pending.current;
    if (!keys) return;
    pending.current = null;
    const marked = Array.from(
      root.current?.querySelectorAll<HTMLElement>("[data-focus-key]") ?? []
    );
    for (const key of keys) {
      const el = marked.find((e) => e.dataset.focusKey === key);
      if (el && !el.hasAttribute("disabled")) {
        el.focus();
        return;
      }
    }
  });
  return (...keys: string[]) => {
    pending.current = keys;
  };
}

export function CutLineCard({
  plan,
  features,
  epics,
  onAdd,
  onMove,
  onRemove,
  onEstimate,
  epicSize,
}: {
  plan: ItemsPlan;
  /** The stored features, in order. */
  features: readonly ReleaseFeature[];
  epics: readonly Pick<Epic, "id" | "title">[];
  onAdd: (feature: Omit<ReleaseFeature, "id">) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onRemove: (feature: ReleaseFeature) => void;
  /** A size for an epic that has no stories yet; null takes it back. */
  onEstimate: (id: string, items: number | null) => void;
  /** What the team's finished epics took, for a starting point. */
  epicSize: { stories: number; epics: number } | null;
}) {
  const [draft, setDraft] = useState<FeatureDraft>(EMPTY_FEATURE_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<"name" | "items", string>>>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const focusAfter = useFocusAfter(rootRef);
  const cut = plan.forecast.cutLine;
  // Matched by id, never by place: each stored feature with its row and its dates.
  const rows = new Map(plan.features.map((r) => [r.id, r]));
  const dates = new Map((cut?.rows ?? []).map((r) => [r.id, r]));
  const target = cut?.target ?? null;
  // The line sits above the first feature that isn't sure to be done by the
  // target: past it, or after an epic nobody has counted.
  const firstBelow = target
    ? features.findIndex((f) => {
        const at = dates.get(f.id);
        return at !== undefined && at.inByTarget !== true;
      })
    : -1;

  const move = (id: string, direction: -1 | 1) => {
    // The same button once it has moved; the other way when that one is now at the end.
    focusAfter(`${direction < 0 ? "up" : "down"}:${id}`, `${direction < 0 ? "down" : "up"}:${id}`);
    onMove(id, direction);
  };
  const remove = (feature: ReleaseFeature, i: number) => {
    // The next feature's Remove, else the one before's, else the name box.
    const near = [features[i + 1], features[i - 1]].filter((f): f is ReleaseFeature => Boolean(f));
    focusAfter(...near.map((f) => `remove:${f.id}`), "feature-name");
    onRemove(feature);
  };

  const submit = () => {
    const result = validateFeatureDraft(draft, epics, features.length);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setDraft(EMPTY_FEATURE_DRAFT);
    onAdd(result.values);
  };

  return (
    <SectionCard title="Features in order" icon={ListOrdered}>
      <div className="space-y-4" ref={rootRef}>
        <p className="text-sm text-sub">
          List the features in the order they&apos;ll be built. Each one&apos;s dates count the ones
          before it, and the target date draws the line: the features above it are done by then in
          at least 85% of runs (the P85 threshold).
        </p>

        {features.length > 0 && (
          <ol aria-label="Features in order" className="space-y-2">
            {features.map((feature, i) => {
              const row = rows.get(feature.id);
              const at = dates.get(feature.id);
              const name = row?.name ?? feature.name;
              const done = at?.inByTarget === true;
              return (
                <li key={feature.id} className="space-y-2" data-feature={feature.id}>
                  {target && i === firstBelow && <CutMark target={target} />}
                  <div
                    className={cn(
                      "flex flex-wrap items-center gap-2 rounded-lg border border-border p-3",
                      // Below the line it has come away from the rest.
                      target && at && !done
                        ? "ml-3 border-dashed bg-surface-deep sm:ml-6"
                        : "bg-card"
                    )}
                  >
                    {target && at && (
                      <TickBox
                        state={done ? "done" : "open"}
                        className="h-6 w-6 shrink-0 self-start"
                      />
                    )}
                    <div className="min-w-0 flex-1 basis-44">
                      <p className="break-words text-sm font-medium text-text">
                        {i + 1}. {name}
                      </p>
                      <p className="text-xs text-sub">
                        {row && countText(row, at?.items ?? row.items, plan.changePct)}
                        {at && !at.unknown
                          ? row?.items === 0
                            ? " · nothing left to count"
                            : ` · ${at.notBefore ? "not before: " : ""}coin flip ${
                                at.p50Date ? formatDay(at.p50Date) : "—"
                              }, commit ${at.p85Date ? formatDay(at.p85Date) : "—"}`
                          : ""}
                        {at?.inByTarget === false ? " · below the line" : ""}
                      </p>
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      <IconButton
                        tooltip={false}
                        label={`Move ${name} up`}
                        icon={<ArrowUp aria-hidden="true" />}
                        disabled={i === 0}
                        data-focus-key={`up:${feature.id}`}
                        onClick={() => move(feature.id, -1)}
                      />
                      <IconButton
                        tooltip={false}
                        label={`Move ${name} down`}
                        icon={<ArrowDown aria-hidden="true" />}
                        disabled={i === features.length - 1}
                        data-focus-key={`down:${feature.id}`}
                        onClick={() => move(feature.id, 1)}
                      />
                      <IconButton
                        tooltip={false}
                        label={`Remove ${name}`}
                        icon={<Trash2 aria-hidden="true" />}
                        data-focus-key={`remove:${feature.id}`}
                        onClick={() => remove(feature, i)}
                      />
                    </div>
                    {row &&
                      (isUnknown(row) || row.count === "estimate" || row.count === "part") && (
                        <NumberField
                          label={`Stories ${name} may need`}
                          suffix="stories"
                          value={feature.items ?? null}
                          placeholder={`e.g. ${epicSize?.stories ?? 8}`}
                          validate={validateItemCount}
                          onChange={() => {}}
                          onCommit={(v) => onEstimate(feature.id, v)}
                          hint={
                            epicSize
                              ? `Your ${epicSize.epics} finished epics took ${plural(epicSize.stories, "story", "stories")} (the median). Used until this one has that many.`
                              : "Used until the epic has that many stories."
                          }
                          className="basis-full sm:max-w-sm"
                        />
                      )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {features.length > 0 && target && firstBelow < 0 && <CutMark target={target} />}

        {features.length > 0 && !cut && (
          <p className="text-sm text-sub">The dates appear once there is a forecast.</p>
        )}
        {cut && !plan.target && (
          <p className="text-sm text-sub">Set a target date under Dates to draw the cut line.</p>
        )}

        {features.length < FEATURES_MAX && (
          <form
            className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            aria-label="Add a feature"
          >
            <Field label="Feature" error={errors.name}>
              {(props) => (
                <Input
                  {...props}
                  data-focus-key="feature-name"
                  value={draft.name}
                  maxLength={120}
                  placeholder="e.g. Saved cards"
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              )}
            </Field>
            <Field label="Items" error={errors.items}>
              {(props) => (
                <Input
                  {...props}
                  inputMode="numeric"
                  value={draft.items}
                  disabled={Boolean(draft.epicId)}
                  placeholder={draft.epicId ? "From the epic" : "e.g. 12"}
                  onChange={(e) => setDraft((d) => ({ ...d, items: e.target.value }))}
                />
              )}
            </Field>
            <Field label="Or an epic">
              {(props) => (
                <select
                  {...props}
                  value={draft.epicId}
                  onChange={(e) => setDraft((d) => ({ ...d, epicId: e.target.value }))}
                  className={cn(
                    inputCls,
                    "h-11 w-full rounded-md border px-2 text-sm pointer-fine:md:h-9"
                  )}
                >
                  <option value="">Type the count</option>
                  {epics.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Button type="submit" size="sm" className="gap-1">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </Button>
          </form>
        )}
        {epics.length === 0 && (
          <p className="text-xs text-sub">
            Epics on the{" "}
            <Link href="/epic-roadmap" className={linkCls}>
              Epic Roadmap
            </Link>{" "}
            can be counted here by their open stories.
          </p>
        )}
      </div>
    </SectionCard>
  );
}

/**
 * A feature's count, and where it comes from: "8 items, 10 with the +30%
 * change · open stories in the epic". `after` is its share of the change.
 */
function countText(row: FeatureRow, after: number, changePct: number | null): string {
  if (isUnknown(row)) {
    return "No stories in the epic yet, so it can't be dated, nor can the ones after it";
  }
  const unwritten = row.unwritten ?? 0;
  const items = `${plural(row.items, "item")}${
    after === row.items ? "" : `, ${fmt(after)} with the ${signedPct(changePct)} change`
  }`;
  const from = {
    typed: "",
    open: " · open stories in the epic",
    estimate: " · your estimate, until the epic has that many stories",
    part: ` · ${plural(row.items - unwritten, "open story", "open stories")}, and ${fmt(unwritten)} more by your estimate`,
    gone: " · its epic is no longer on the roadmap, so nothing is counted",
    unsplit: "",
  }[row.count];
  return `${items}${from}`;
}

function CutMark({ target }: { target: string }) {
  return (
    <p className="flex items-center gap-1 py-1 text-xs font-medium text-warning" data-cut-line>
      <span className="shrink-0 rounded-[4px_7px_5px_8px] border border-warning bg-card px-2 py-1">
        Cut line: {formatDay(target)}
      </span>
      <InkScissors className="ml-1" />
      <span className="flex-1 border-t-2 border-dashed border-warning" aria-hidden="true" />
    </p>
  );
}
