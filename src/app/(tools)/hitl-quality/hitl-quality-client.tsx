"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { Users, Plus, Trash2, Beaker, Sparkles } from "lucide-react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { turnOf } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import { Ruler } from "@/components/ink/ruler";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, type ToggleOption } from "@/components/ui/toggle-group";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import type { HitlReview, Workspace } from "@/lib/stores/workspace-types";
import { generateHitlPrompts } from "@/lib/ai-prompts/hitl-quality";
import { usePersistedLocal } from "@/lib/utils/use-persisted";
import { DEFAULT_BAR, RECENT_DAYS, validBar } from "@/lib/hitl/agreement";
import {
  AGREED,
  DISAGREED,
  RATING_ART,
  SLIPS,
  UNRATED,
} from "@/lib/ink/drawings/options/hitl-quality";
import type { InkDrawing } from "@/lib/ink/types";
import { unpainted } from "@/lib/ink/unpainted";
import { AgreementCard } from "./agreement-card";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { HITL_ACTIONS } from "@/lib/history/event-actions";
import { useActiveLlm } from "@/lib/llm/use-active-llm";
import { NO_VALUE, plural } from "@/lib/charts/chart-text";
import { focusFirstInvalid, hasErrors, type FormErrors } from "@/lib/utils/form";
import { hasReviewContext, REVIEW_CONTEXT_MESSAGE } from "@/lib/hitl/review";
import { savedDay } from "@/lib/utils/formatters";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";

// Lazy-load — keep adapter chunks out of the eager bundle for users who
// only manually log reviewer ratings.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => (
      <div className="text-xs text-sub p-2 border border-border rounded">Loading panel…</div>
    ),
  }
);

/** The team's agreement bar, kept in this browser. */
const BAR_KEY = "agile-toolkit:hitl-agreement-bar";

// Recharts loads with the trend chart, not the page.
const HitlMeanRatingChart = dynamic(
  part(() => import("./charts").then((m) => m.HitlMeanRatingChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

/** Reviews listed before "Show all". */
const REVIEWS_SHOWN = 50;

type Agreement = "agreed" | "disagreed";

const AGREEMENT_OPTIONS: ToggleOption<Agreement>[] = [
  { value: "agreed", label: "Agreed with the model", art: AGREED },
  { value: "disagreed", label: "Disagreed with the model", art: DISAGREED },
];

const NO_SLIPS = unpainted(SLIPS);
const NO_AGREED = unpainted(AGREED);

type ReviewField = "feature" | "rating" | "agreed";

/**
 * What a review still needs before Log saves it. Rating and agreement start
 * unanswered and must be chosen: an untouched form used to log a 3/5 and
 * "agreed" the reviewer never gave, which pulled the mean towards 3 and the
 * agreement rate towards 100% (audit E16/T096).
 */
function reviewErrors(d: {
  feature: string;
  reviewer: string;
  reason: string;
  rating: HitlReview["rating"] | null;
  agreed: boolean | null;
}): FormErrors<ReviewField> {
  const errors: FormErrors<ReviewField> = {};
  // At least one identifying field, or the row can't be traced back. Same
  // rule and message as the agent's record_review (lib/hitl/review).
  if (!hasReviewContext(d)) errors.feature = REVIEW_CONTEXT_MESSAGE;
  if (d.rating === null) errors.rating = "Choose a rating.";
  if (d.agreed === null) errors.agreed = "Choose whether the reviewer agreed with the model.";
  return errors;
}

export function HitlQualityClient() {
  const list = useWorkspaceStore((s) => s.hitlReviews ?? []);
  const [storedBar, setBar] = usePersistedLocal<unknown>(BAR_KEY, DEFAULT_BAR);
  const bar = validBar(storedBar) ?? DEFAULT_BAR;
  const [days, setDays] = useState<number | null>(RECENT_DAYS);
  const upsert = useWorkspaceStore((s) => s.upsertHitlReview);
  const removeOne = useWorkspaceStore((s) => s.removeHitlReview);
  const { log } = useHistoryLogger("hitl-quality");
  const exportRef = useRef<HTMLDivElement>(null);

  const [feature, setFeature] = useState("");
  const [reviewer, setReviewer] = useState("");
  // Unanswered until chosen: null is "not yet answered", never a default.
  const [rating, setRating] = useState<HitlReview["rating"] | null>(null);
  const [agreed, setAgreed] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  // Messages show after the first Log that couldn't save, then stay live.
  const [attempt, setAttempt] = useState(0);
  const [allReviews, setAllReviews] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const errors = reviewErrors({ feature, reviewer, reason, rating, agreed });
  const shown: FormErrors<ReviewField> = attempt > 0 ? errors : {};
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(formRef.current);
  }, [attempt]);

  // --- BYOK generate-first-pass state ---
  // Lets reviewers run a candidate prompt through their active provider
  // and read the streamed output before deciding the rating they'll log
  // below. Deliberately separate state from the review form — the BYOK
  // prompt is observational scaffolding, not part of the persisted row.
  const llm = useActiveLlm();
  const [livePrompt, setLivePrompt] = useState("");

  function add() {
    // Nothing is saved until the review is complete (see reviewErrors); a
    // failed Log shows what's missing and focuses it.
    if (hasErrors(errors) || rating === null || agreed === null) {
      setAttempt((n) => n + 1);
      return;
    }
    const item: HitlReview = {
      id: crypto.randomUUID(),
      feature: feature.trim() || undefined,
      reviewer: reviewer.trim() || undefined,
      rating,
      agreedWithModel: agreed,
      reason: reason.trim().slice(0, 4000) || undefined,
      loggedAt: new Date().toISOString(),
    };
    upsert(item);
    log(HITL_ACTIONS.REVIEW_LOGGED, { rating, agreed });
    // BUG-T3-hitl-quality-2: reset every draft field, not just reason.
    // Carrying stale feature/reviewer/rating/agreed into the next log
    // silently attaches them to the wrong row. The next review starts
    // unanswered again, not pre-rated.
    setReason("");
    setFeature("");
    setReviewer("");
    setRating(null);
    setAgreed(null);
    setAttempt(0);
  }

  function remove({ id, feature, reviewer }: HitlReview) {
    removeRowWithUndo({
      name: feature || (reviewer ? `Review by ${reviewer}` : "Review"),
      lists: ["hitlReviews"],
      remove: () => removeOne(id),
    });
    log(HITL_ACTIONS.REVIEW_REMOVED, { id });
  }

  // Drop entries with malformed ratings before averaging — a hand-edited
  // localStorage payload could have a rating outside 1..5, which would
  // skew the mean indefinitely. Same for trend math below.
  // BUG-RD3-hitl-quality-1: `Number.isFinite` alone passes a rating of
  // 6 (or 0, or -3) since those are finite numbers. The chart's Y axis
  // is `domain={[1, 5]}` so an out-of-range mean clips off the chart
  // silently — the user sees a flat line at the top/bottom of the
  // axis with no hint that real data is being hidden. Bound the
  // rating to the documented 1..5 scale at the filter step.
  const validList = useMemo(
    () =>
      list.filter(
        (x) =>
          Number.isFinite(x.rating) &&
          x.rating >= 1 &&
          x.rating <= 5 &&
          typeof x.loggedAt === "string"
      ),
    [list]
  );
  // null until something is rated: 0.00 read as the worst rating there is.
  const meanRating =
    validList.length === 0 ? null : validList.reduce((s, x) => s + x.rating, 0) / validList.length;
  // Agreement over the reviews that answered it, shown with its own count.
  const agreementAnswered = validList.filter((x) => typeof x.agreedWithModel === "boolean");
  const agreedCount = agreementAnswered.filter((x) => x.agreedWithModel).length;
  const agreementRate =
    agreementAnswered.length === 0
      ? null
      : Math.round((agreedCount / agreementAnswered.length) * 100);

  // Per-day rolling
  const trendData = useMemo(() => {
    const byDay: Record<string, { date: string; mean: number; n: number; sum: number }> = {};
    for (const x of validList) {
      // `savedDay` throws on non-strings; we already filtered above but
      // re-check defensively so the type narrows cleanly.
      const day = typeof x.loggedAt === "string" ? savedDay(x.loggedAt) : "";
      if (!day) continue;
      if (!byDay[day]) byDay[day] = { date: day, mean: 0, n: 0, sum: 0 };
      byDay[day].n++;
      byDay[day].sum += x.rating;
    }
    return Object.values(byDay)
      .map((d) => ({ ...d, mean: d.n > 0 ? d.sum / d.n : 0 }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [validList]);

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
        hitlReviews: s.hitlReviews,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "HITL Quality Tracker",
      // R5: pass validList — the prompt should only see well-formed entries.
      // Mixing in malformed entries previously surfaced inconsistent stats
      // between prompt and on-screen KPIs.
      prompts: generateHitlPrompts({ items: validList, bar, days }, workspace),
    }),
    [validList, bar, days, workspace]
  );

  const csvData = {
    headers: ["Date", "Feature", "Reviewer", "Rating", "Agreed with model", "Reason"],
    // R5: was `list.map(...)` calling `.slice` on a possibly non-string
    // `loggedAt` (corrupt persisted entry) → CSV export crashed. Use
    // validList AND coerce defensively.
    rows: validList.map((x) => [
      savedDay(String(x.loggedAt ?? "")),
      x.feature ?? "",
      x.reviewer ?? "",
      x.rating,
      x.agreedWithModel ? "yes" : "no",
      x.reason ?? "",
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="hitl-quality"
      title="Human-in-the-Loop Quality Tracker"
      description="Capture reviewer ratings, how often reviewers agree with the model's output, and the mean rating over time."
    >
      <div ref={exportRef} className="space-y-4">
        <div className="@container">
          <div className="grid grid-cols-1 @xl:grid-cols-3 gap-3">
            {/* BUG-T3-hitl-quality-1: report valid-vs-total so the KPI
                matches the data the mean/agreement are computed against. */}
            <KPI
              label="Reviews"
              value={
                validList.length === list.length
                  ? String(list.length)
                  : `${validList.length} / ${list.length}`
              }
              art={list.length > 0 ? SLIPS : NO_SLIPS}
            />
            <KPI label="Mean rating" value={meanRating === null ? NO_VALUE : meanRating.toFixed(2)}>
              <div className="flex items-end text-xs text-sub" aria-hidden="true">
                1
                <Ruler
                  min={1}
                  max={5}
                  ticks={4}
                  marks={meanRating === null ? [] : [{ kind: "now", at: meanRating }]}
                  className="mb-0.5 min-w-0 flex-1"
                />
                5
              </div>
            </KPI>
            {/* The share of reviews where the reviewer agreed with the model's
                output, not agreement between reviewers. No colour: it mixes
                every feature, so it can hide one that fails (see below), and
                it is over all time while the list below starts at 90 days. */}
            <KPI
              label="Reviewer–model agreement"
              value={agreementRate === null ? NO_VALUE : `${agreementRate}%`}
              detail={
                agreementRate === null
                  ? undefined
                  : `All time, every feature: ${agreedCount} of ${plural(agreementAnswered.length, "review")}`
              }
              art={agreementRate === null ? NO_AGREED : AGREED}
            />
          </div>
        </div>

        <AgreementCard reviews={validList} days={days} onDays={setDays} bar={bar} onBar={setBar} />

        {/* BYOK generate-first-pass — reviewer pastes the prompt-under-test,
            sees the streamed model output, then uses the existing Log review
            form below to record their rating + agreement. The output is
            ephemeral; only the review row is persisted. */}
        <SectionCard title="Generate first pass (BYOK)" icon={Beaker}>
          <p className="text-xs text-sub mb-3">
            Run a candidate prompt through your active BYOK provider so the reviewer can see the
            model output before logging a rating below. The output isn&apos;t saved — only the
            review you log is.
          </p>
          {!llm.isReady ? (
            <div className="flex flex-col items-start gap-2 p-3 border border-dashed border-border rounded text-sub text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-accent" />
                No BYOK provider configured yet.
              </span>
              <Button size="sm" variant="outline" onClick={llm.openSettings} className="gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Open AI settings
              </Button>
            </div>
          ) : (
            <>
              <Textarea
                value={livePrompt}
                onChange={(e) => setLivePrompt(e.target.value)}
                placeholder="The prompt the reviewer is grading…"
                aria-label="Prompt under review"
                rows={3}
                className="font-mono text-xs"
              />
              {/* Only mount the panel once a prompt is typed — the Run button
                  inside would otherwise sit disabled with empty input. */}
              {livePrompt.trim().length > 0 && (
                <div className="mt-3">
                  <AiRunPanel prompt={livePrompt} toolName="HITL first-pass" />
                </div>
              )}
            </>
          )}
        </SectionCard>

        <SectionCard title="Log review" icon={Plus} gateUntilHydrated>
          <div className="@container">
            <div ref={formRef} className="grid grid-cols-2 gap-2 @2xl:grid-cols-3">
              <div className="min-w-0">
                <Input
                  placeholder="Feature"
                  aria-label="Feature"
                  value={feature}
                  onChange={(e) => setFeature(e.target.value)}
                  aria-invalid={shown.feature ? true : undefined}
                  aria-describedby={shown.feature ? `${errorId}-feature` : undefined}
                />
                {shown.feature && (
                  <p id={`${errorId}-feature`} className="mt-1 text-xs text-danger" role="alert">
                    {shown.feature}
                  </p>
                )}
              </div>
              <Input
                placeholder="Reviewer"
                aria-label="Reviewer"
                value={reviewer}
                onChange={(e) => setReviewer(e.target.value)}
              />
              {/* A narrow card's whole row: half of it cut "Choose a rating" short. */}
              <div className="col-span-2 min-w-0 @2xl:col-span-1">
                {/* A native menu holds no pictures, so the chosen one stands beside it. */}
                <div className="flex items-center gap-2">
                  <InkArt
                    drawing={rating === null ? UNRATED : RATING_ART[rating - 1]}
                    still
                    className="h-10 w-10 shrink-0"
                  />
                  <select
                    aria-label="Reviewer rating, 1 to 5"
                    className="w-full min-w-0 rounded-md border border-border bg-surface px-3 py-2 text-sm"
                    value={rating ?? ""}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setRating(
                        e.target.value !== "" && n >= 1 && n <= 5
                          ? (n as HitlReview["rating"])
                          : null
                      );
                    }}
                    aria-invalid={shown.rating ? true : undefined}
                    aria-describedby={shown.rating ? `${errorId}-rating` : undefined}
                  >
                    <option value="">Choose a rating</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        Rating {n}/5
                      </option>
                    ))}
                  </select>
                </div>
                {shown.rating && (
                  <p id={`${errorId}-rating`} className="mt-1 text-xs text-danger" role="alert">
                    {shown.rating}
                  </p>
                )}
              </div>
              <div
                className="col-span-2 flex flex-wrap items-center gap-2 @2xl:col-span-3"
                data-scale-invalid={shown.agreed ? "true" : undefined}
              >
                {/* The radio group carries the same name; this is the visible label. */}
                <span className="text-sm text-text" aria-hidden="true">
                  Did the reviewer agree with the model output?
                </span>
                <ToggleGroup
                  label="Did the reviewer agree with the model output?"
                  size="sm"
                  options={AGREEMENT_OPTIONS}
                  className="grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]"
                  value={agreed === null ? null : agreed ? "agreed" : "disagreed"}
                  onValueChange={(v) => setAgreed(v === "agreed")}
                  aria-describedby={shown.agreed ? `${errorId}-agreed` : undefined}
                />
                {shown.agreed && (
                  <p id={`${errorId}-agreed`} className="w-full text-xs text-danger" role="alert">
                    {shown.agreed}
                  </p>
                )}
              </div>
            </div>
          </div>
          <Textarea
            placeholder="Reason / notes (optional)"
            aria-label="Reason or notes (optional)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-2"
            rows={2}
          />
          <Button onClick={add} className="mt-3 gap-1">
            <Plus className="w-4 h-4" />
            Log
          </Button>
        </SectionCard>

        {trendData.length > 1 && (
          <SectionCard title="Mean rating over time" icon={Users}>
            <div className="-mx-2 h-56">
              <HitlMeanRatingChart data={trendData} />
            </div>
          </SectionCard>
        )}

        {list.length > 0 && (
          <SectionCard
            title={`Reviews (${list.length})`}
            icon={Users}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="hitl-reviews"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            {/* The rest used to be left out without a word, so a wrong rating
                among them still counted and couldn't be found or removed. */}
            {validList.length > REVIEWS_SHOWN && (
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="text-xs text-sub">
                  {allReviews
                    ? `Showing all ${validList.length} reviews.`
                    : `Showing the latest ${REVIEWS_SHOWN} of ${validList.length} reviews. The mean, the agreement and the export include them all.`}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  aria-expanded={allReviews}
                  onClick={() => setAllReviews((v) => !v)}
                >
                  {allReviews ? `Show the latest ${REVIEWS_SHOWN}` : `Show all ${validList.length}`}
                </Button>
              </div>
            )}
            <ul className="divide-y divide-border border-y border-border">
              {/* R11-fix: render `validList` instead of raw `list`. A
                  persisted entry with non-string `loggedAt` (older schema
                  or hand-edited localStorage) crashed `x.loggedAt.slice(0,10)`
                  here, killing the entire page. `validList` is already
                  type-narrowed at the top of the component. */}
              {[...validList]
                .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime())
                .slice(0, allReviews ? undefined : REVIEWS_SHOWN)
                .map((x) => (
                  <li
                    key={x.id}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 py-2 text-sm"
                  >
                    <span className="font-mono text-xs text-sub">{savedDay(x.loggedAt)}</span>
                    <InkArt
                      drawing={RATING_ART[x.rating - 1] ?? UNRATED}
                      still
                      className="h-7 w-7 shrink-0"
                    />
                    <span className="w-4 font-bold text-text">{x.rating}</span>
                    {x.feature && <span className="min-w-0 text-text">{x.feature}</span>}
                    {x.reviewer && <span className="min-w-0 text-xs text-sub">— {x.reviewer}</span>}
                    <span className="ml-auto flex shrink-0 items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-xs ${x.agreedWithModel ? "text-success" : "text-danger"}`}
                      >
                        <SameOrNot same={x.agreedWithModel} />
                        {x.agreedWithModel ? "agreed" : "disagreed"}
                      </span>
                      <button
                        data-remove-row
                        onClick={(e) =>
                          removeFocusedRow(
                            e.currentTarget,
                            () => remove(x),
                            () => formRef.current?.querySelector<HTMLElement>("input")
                          )
                        }
                        aria-label="Remove review"
                        className="min-touch-coarse -m-1 p-1 text-sub hover:text-danger"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </span>
                  </li>
                ))}
            </ul>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}

/** An equals sign, or one struck through. */
function SameOrNot({ same }: { same: boolean }) {
  return (
    <svg viewBox="0 0 14 14" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" focusable="false">
      <path
        d={
          same
            ? "M2.4 4.8L11.6 4.6M2.4 9.4L11.6 9.2"
            : "M2.4 4.8L11.6 4.6M2.4 9.4L11.6 9.2M9.6 1.4L4.4 12.8"
        }
        className="ink-rule"
        stroke="currentColor"
        strokeWidth={1.9}
      />
    </svg>
  );
}

/** The number stays the label's next sibling, and its detail the one after: the tests read them so. */
function KPI({
  label,
  value,
  detail,
  art,
  children,
}: {
  label: string;
  value: string;
  /** The count behind a rate, e.g. "3 of 4 reviews". */
  detail?: string;
  art?: InkDrawing;
  children?: ReactNode;
}) {
  return (
    <Card className="taped border-border bg-surface" style={turnOf(label, 7)}>
      <CardContent className="p-3 sm:p-4">
        {art && (
          <InkArt drawing={art} still rich className="float-right -mr-1 -mt-1 ml-2 h-12 w-12" />
        )}
        <div className="text-xs text-sub">{label}</div>
        <div className="mt-1 font-data text-2xl font-semibold leading-tight text-text">{value}</div>
        {detail && <div className="mt-0.5 text-xs text-sub">{detail}</div>}
        {children}
      </CardContent>
    </Card>
  );
}
