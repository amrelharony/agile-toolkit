"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { PersonBadge } from "@/components/ink/person-badge";
import { TallyStrokes } from "@/components/ink/tally-strokes";
import { TrendArrow } from "@/components/ink/trend-arrow";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { AmrStill } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { useItemForm } from "@/components/shared/item-form";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, Phone, Calendar, AlertTriangle, Flame, User } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OncallRoster } from "@/lib/stores/workspace-types";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { ONCALL_ACTIONS } from "@/lib/history/event-actions";
import { generateOncallRosterPrompts } from "@/lib/ai-prompts/oncall-roster";
import { SmartInput } from "@/components/shared/smart-input";
import { PAGER_RINGS, PAGE_BELLS } from "@/lib/ink/drawings/options/oncall-roster";
import {
  HEAVY_FROM,
  MIN_PAGES_TO_JUDGE,
  RATE_WEEKS,
  RECENT_WEEKS,
  RISK_ABOVE,
  hasDates,
  rotaLoad,
  teamWeeksText,
  unclearText,
  type LoadBand,
  type PersonLoad,
  type RotaLoad,
} from "@/lib/oncall/load";
import { todayIso as localDate } from "@/lib/sprints/series";
import { listAnd, plural } from "@/lib/charts/chart-text";
import { usePredictedDefault } from "@/lib/predictions/use-predicted-default";
import { enoughData } from "@/lib/analytics/min-sample";
import { mannKendall } from "@/lib/analytics/trend-test";
import { changeConfidence, changePoints, changeText } from "@/lib/analytics/changepoint";
import { AMR_NEEDS_AN_OWNER } from "@/lib/mascot/pictures/needs-an-owner";
import { AMR_PLAN_AHEAD } from "@/lib/mascot/pictures/plan-ahead";
import type { CausalAnnotationData } from "@/components/charts/causal-annotation";
import { part } from "@/components/shared/page-part";
import { useDraftDay, useToday } from "@/hooks/use-today";
import { useTypedDraft } from "@/hooks/use-typed-draft";
// Which shift a page is credited to: shared with the agent's log_page.
import { rankedOnCall, shiftsOnCallAt } from "@/lib/oncall/shifts";
import { focusBeside } from "@/lib/utils/focus-soon";
import { hasErrors, requiredErrors, type Validation } from "@/lib/utils/form";
import { todayLocalISO } from "@/lib/utils/formatters";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { undoable } from "@/lib/utils/undoable";
import { pText } from "@/lib/analytics/p-text";
import { PagerWith, RATE_FULL, RateGauge, RotaLanes } from "./rota-art";

// Recharts loads with the paging chart, not the page.
const PagingFrequencyChart = dynamic(
  part(() => import("./charts").then((m) => m.PagingFrequencyChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

type Severity = "sev1" | "sev2" | "sev3" | "sev4";

interface OncallShift {
  id: string;
  person: string;
  startDate: string;
  endDate: string;
  description?: string;
}

interface Page {
  id: string;
  shiftId: string;
  ts: string;
  severity: Severity;
  description?: string;
}

interface OncallState {
  shifts: OncallShift[];
  pages: Page[];
  /** Operator-supplied expected pages per week (default for capacity planning). */
  expectedPagesPerWeek?: number;
}

const DEFAULT_STATE: OncallState = { shifts: [], pages: [] };

const OR_ID = "oncallRoster:current"; // MUST match OR_ID in oncall-roster.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// shift/page writes round-trip into the UI. Drop-in [state, setState] bridging
// the local OncallState shape to the OncallRoster entity (structurally equal).
function useOncallRoster(): [
  OncallState,
  (u: OncallState | ((p: OncallState) => OncallState)) => void,
] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.oncallRosters ?? []).find((d) => d.id === OR_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertOncallRoster);
  const state: OncallState = doc
    ? { shifts: doc.shifts, pages: doc.pages, expectedPagesPerWeek: doc.expectedPagesPerWeek }
    : DEFAULT_STATE;
  const setState = (u: OncallState | ((p: OncallState) => OncallState)) => {
    const cur = (useWorkspaceStore.getState().oncallRosters ?? []).find(
      (d: OncallRoster) => d.id === OR_ID
    );
    const curState: OncallState = cur
      ? { shifts: cur.shifts, pages: cur.pages, expectedPagesPerWeek: cur.expectedPagesPerWeek }
      : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({
      id: OR_ID,
      shifts: next.shifts,
      pages: next.pages,
      expectedPagesPerWeek: next.expectedPagesPerWeek,
    });
  };
  return [state, setState];
}

const SEVERITY_LABEL: Record<Severity, string> = {
  sev1: "SEV-1",
  sev2: "SEV-2",
  sev3: "SEV-3",
  sev4: "SEV-4",
};

const SEVERITY_BADGE: Record<Severity, string> = {
  sev1: "bg-danger/15 text-danger border-danger/40",
  sev2: "bg-danger/10 text-danger border-danger/30",
  sev3: "bg-warning/10 text-warning border-warning/30",
  sev4: "bg-accent/10 text-accent border-accent/30",
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function burnoutTone(count: number): "default" | "warning" | "danger" {
  if (count > 5) return "danger";
  if (count >= 3) return "warning";
  return "default";
}

/**
 * Colours for a load's band (lib/oncall/load.ts). No colour for a planned
 * shift, or for a rate that rests on one or two pages.
 */
function burnoutClasses(band: LoadBand | null): string {
  if (band === "risk") return "border-danger/40 bg-danger/10 text-danger";
  if (band === "heavy") return "border-warning/40 bg-warning/10 text-warning";
  if (band === "light") return "border-success/40 bg-success/10 text-success";
  return "border-border bg-surface text-text";
}

/** What the weekly pages are doing, on a slip of paper. */
const CHIP =
  "ink-note inline-flex min-w-0 items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-text";

const BAND_FILL: Record<LoadBand, string> = {
  light: "bg-success",
  heavy: "bg-warning",
  risk: "bg-danger",
  unclear: "bg-sub",
};

/** A rate in a tube with the page's two limits ruled on it. */
function RateMeter({ rate, band }: { rate: number; band: LoadBand }) {
  return (
    <span className="relative block w-24" aria-hidden="true">
      <Meter value={rate} max={RATE_FULL} fill={BAND_FILL[band]} small />
      {[HEAVY_FROM, RISK_ABOVE].map((limit) => (
        <span
          key={limit}
          className="absolute -bottom-1 -top-1 border-l border-text"
          style={{ left: `${(limit / RATE_FULL) * 100}%` }}
        />
      ))}
    </span>
  );
}

/**
 * What stands under the team's rate: whose it is and over which weeks, or
 * why there is none, then what the team got lately and expected.
 */
function teamHint({ team, weekly, planned }: RotaLoad, expected: number | undefined): string {
  if (team.days === 0) return planned > 0 ? "no shift has started yet" : "no shifts yet";
  const own =
    team.per7Days === null
      ? `no shift in the last ${RATE_WEEKS} weeks`
      : team.band === "unclear"
        ? unclearText({ pages: team.recentPages, days: team.recentDays })
        : `each person, over the last ${RATE_WEEKS} weeks`;
  if (weekly === null) return own;
  const wanted = expected === undefined ? "" : `, ${expected} a week expected`;
  return `${own}; the team got ${teamWeeksText(weekly)}${wanted}`;
}

/** "4", "4 and 2 planned" or "2 planned". */
function shiftsText({ shifts, planned }: PersonLoad): string {
  if (planned === 0) return String(shifts);
  return shifts > 0 ? `${shifts} and ${planned} planned` : `${planned} planned`;
}

interface ShiftDraft {
  person: string;
  startDate: string;
  endDate: string;
  description: string;
}

interface PageDraft {
  severity: Severity;
  description: string;
  /**
   * The shift picked to take the page when more than one is on call;
   * unset (or no longer on call) means the preselected one, the newest
   * start (on equal starts, the one added first).
   */
  shiftId?: string;
}

const RECIPIENT_SELECT_CLASS =
  "flex h-11 w-full min-w-0 rounded-md border border-border bg-surface px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm";

/** "Ana (2026-05-01 → 2026-05-07)": a shift as Log a page names it. */
function shiftLabel(s: OncallShift): string {
  return `${s.person} (${s.startDate} → ${s.endDate})`;
}

/**
 * Why Log a page preselects the first of `onCall` (2+ shifts, ranked by
 * rankedOnCall). "These shifts started the same day" only when every one
 * did: with an older shift still on call, only the newest ones tie.
 */
function recipientHint(onCall: readonly OncallShift[]): string {
  const tied = onCall.filter((s) => s.startDate === onCall[0].startDate).length;
  if (tied === 1)
    return "The newest shift is preselected, as a hand-over goes to the incoming shift. Pick who took this page.";
  if (tied === onCall.length)
    return "These shifts started the same day; the one added first is preselected. Pick who took this page.";
  return `The ${tied} newest shifts started the same day; the one of them added first is preselected. Pick who took this page.`;
}

function emptyShiftDraft(today: string): ShiftDraft {
  return { person: "", startDate: today, endDate: today, description: "" };
}

type ShiftField = "person" | "startDate" | "endDate";

/** A shift needs somebody and both its days, the last not before the first. */
function validateShift(d: ShiftDraft): Validation<Omit<OncallShift, "id">, ShiftField> {
  const { startDate, endDate } = d;
  const errors = requiredErrors<ShiftField>(
    { person: d.person, startDate, endDate },
    {
      person: "Say who is on call.",
      startDate: "Pick the first day.",
      endDate: "Pick the last day.",
    }
  );
  if (startDate && endDate && endDate < startDate) {
    errors.endDate = "The end date is before the start date.";
  }
  if (hasErrors(errors)) return { ok: false, errors };
  const description = d.description.trim() || undefined;
  return { ok: true, values: { person: d.person.trim(), startDate, endDate, description } };
}

function emptyPageDraft(): PageDraft {
  return { severity: "sev3", description: "" };
}

/**
 * Smart-default-backed input for the operator's expected pages-per-week.
 * Used as a capacity-planning anchor and surfaced as a SectionCard widget.
 */
function ExpectedPagesInput({
  id,
  value,
  commit,
}: {
  id?: string;
  value: number | undefined;
  commit: (next: number | undefined) => void;
}) {
  const saved = value === undefined ? "" : String(value);
  const [draft, setDraft] = useTypedDraft(saved);
  const pred = usePredictedDefault<number>("oncall-roster", "expectedPagesPerWeek", 5);
  return (
    <SmartInput<number>
      predicted={pred}
      onAccept={(v) => {
        setDraft(String(v));
        commit(v);
      }}
      render={({ ghost, onTab, chip }) => (
        <div className="flex flex-col gap-1">
          <Input
            id={id}
            type="number"
            min={0}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => {
              // "5-" reads as "", the same as an emptied box, and nobody
              // expects fewer than no pages: the saved number comes back.
              if (e.currentTarget.validity?.badInput || Number(draft) < 0) {
                // A draft of "" stays "": React sees no change in the box.
                e.currentTarget.value = saved;
                setDraft(saved);
                return;
              }
              if (draft === "") {
                if (value !== undefined) commit(undefined);
                return;
              }
              const n = Number(draft);
              if (Number.isFinite(n) && n !== value) commit(n);
            }}
            onKeyDown={onTab}
            placeholder={ghost ?? "e.g. 5"}
            className="bg-surface border-border font-data"
            aria-label="Expected pages per week"
          />
          {draft === "" && chip}
        </div>
      )}
    />
  );
}

export function OncallRosterClient() {
  const [state, setState] = useOncallRoster();
  const { log } = useHistoryLogger("oncall-roster");
  const today = useToday();
  const addShift = (values: Omit<OncallShift, "id">) => {
    const shift: OncallShift = { id: crypto.randomUUID(), ...values };
    setState((s) => ({ ...s, shifts: [...s.shifts, shift] }));
    log(ONCALL_ACTIONS.SHIFT_ADDED, {
      shiftId: shift.id,
      person: shift.person,
      startDate: shift.startDate,
      endDate: shift.endDate,
      description: shift.description,
    });
  };
  const shiftForm = useItemForm<ShiftDraft, Omit<OncallShift, "id">, ShiftField>({
    initial: () => emptyShiftDraft(today),
    validate: validateShift,
    onSave: (values) => {
      addShift(values);
      pickedEnd.current = today;
    },
  });
  const { draft: shiftDraft, errors: shiftErrors } = shiftForm;
  // The end date as picked: a later start moves the box along, and a start
  // put back (or a date typed one number at a time) finds the picked one again.
  const pickedEnd = useRef(shiftDraft.endDate);
  const updateEnd = (patch: Partial<ShiftDraft>) => {
    if (patch.endDate !== undefined) pickedEnd.current = patch.endDate;
    shiftForm.update(patch);
  };
  const pickStart = (startDate: string) => {
    const end = pickedEnd.current;
    shiftForm.update({ startDate, endDate: end && end < startDate ? startDate : end });
  };
  // Both days move on together: a shift somebody gave its own length stays.
  const untouched = shiftDraft.startDate === shiftDraft.endDate;
  useDraftDay(shiftForm, untouched ? "startDate" : null, today);
  useDraftDay({ ...shiftForm, update: updateEnd }, untouched ? "endDate" : null, today);
  const [pageDraft, setPageDraft] = useState<PageDraft>(emptyPageDraft);
  const [now, setNow] = useState<number>(() => Date.now());

  // Re-evaluate "active shift" once a minute so the UI doesn't go stale.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const removeShift = (id: string) => {
    const at = state.shifts.findIndex((s) => s.id === id);
    const shift = state.shifts[at];
    if (!shift) return;
    // Its pages go with it, to keep the counts honest.
    const pages = state.pages.filter((p) => p.shiftId === id);
    const andPages =
      pages.length === 0
        ? ""
        : pages.length === 1
          ? " and its page"
          : ` and its ${pages.length} pages`;
    undoable({
      label: `Removed ${shift.person}'s shift${andPages}`,
      apply: () =>
        setState((s) => ({
          ...s,
          shifts: s.shifts.filter((x) => x.id !== id),
          pages: s.pages.filter((p) => p.shiftId !== id),
        })),
      revert: () =>
        setState((s) => {
          if (s.shifts.some((x) => x.id === id)) return s;
          const shifts = [...s.shifts];
          shifts.splice(Math.min(at, shifts.length), 0, shift);
          return { ...s, shifts, pages: [...s.pages, ...pages] };
        }),
    });
    log(ONCALL_ACTIONS.SHIFT_REMOVED, {
      shiftId: id,
      person: shift.person,
    });
  };

  // The shifts on call now, the one a page is credited to by default first
  // (the newest start; on equal starts, the one added first). With more than
  // one, Log a page asks who took the page (audit E19/T060: it always went
  // to the first, so a second responder could never be credited).
  const onCall = useMemo(
    () => rankedOnCall(shiftsOnCallAt(state.shifts, now)),
    [state.shifts, now]
  );
  const active = onCall[0] ?? null;
  const recipient = onCall.find((s) => s.id === pageDraft.shiftId) ?? active;

  const logPage = () => {
    if (!recipient) return;
    const page: Page = {
      id: crypto.randomUUID(),
      shiftId: recipient.id,
      ts: new Date(now).toISOString(),
      severity: pageDraft.severity,
      description: pageDraft.description.trim() || undefined,
    };
    setState((s) => ({ ...s, pages: [...s.pages, page] }));
    log(ONCALL_ACTIONS.PAGE_LOGGED, {
      pageId: page.id,
      shiftId: recipient.id,
      person: recipient.person,
      severity: page.severity,
      description: page.description,
    });
    setPageDraft(emptyPageDraft());
  };

  const removePage = (id: string) => {
    const page = state.pages.find((p) => p.id === id);
    if (!page) return;
    undoable({
      label: `Removed the ${SEVERITY_LABEL[page.severity]} page`,
      apply: () => setState((s) => ({ ...s, pages: s.pages.filter((p) => p.id !== id) })),
      revert: () =>
        setState((s) =>
          s.pages.some((p) => p.id === id) ? s : { ...s, pages: [...s.pages, page] }
        ),
    });
    log(ONCALL_ACTIONS.PAGE_REMOVED, { pageId: id });
  };

  const sortedShifts = useMemo(
    () => [...state.shifts].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [state.shifts]
  );

  // Every rate on the page: over the days served, planned shifts left out.
  const day = localDate(new Date(now));
  const load = useMemo(
    () => rotaLoad(state.shifts, state.pages, day),
    [state.shifts, state.pages, day]
  );
  const { team } = load;
  const teamRate = team.band === "unclear" ? null : team.per7Days;

  const pagesThisMonth = useMemo(() => {
    // Strict 30-day rolling window — avoids `setMonth(-1)` quirks around
    // month-end (e.g. Mar 31 → Mar 3 rather than Feb 28).
    const cutoffMs = now - 30 * 86400000;
    return state.pages.filter((p) => new Date(p.ts).getTime() >= cutoffMs).length;
  }, [state.pages, now]);

  const personStats = useMemo(
    () => load.people.map((p) => ({ ...p, totalPages: p.pages })),
    [load.people]
  );

  // Nobody is top-paged until someone has been paged (audit T060: with every
  // count at 0, the first person in the roster was named). A tie names them all.
  const topPages = personStats[0]?.totalPages ?? 0;
  const topPaged = personStats.filter((p) => topPages > 0 && p.totalPages === topPages);
  const topPagedPerson =
    topPaged.length === 0
      ? null
      : topPaged.length > 3
        ? `${topPaged.length} people`
        : listAnd(topPaged.map((p) => p.person));

  // ── Tier-2: weekly paging trend + lasting changes ─────────────────
  // Bucket pages into the most recent 26 calendar weeks: 25 full weeks
  // plus the current (partial) week as the final bucket. Older pages are
  // dropped so the chart stays focused on current paging behaviour.
  const weeklyPageSeries = useMemo<{
    counts: number[];
    weekLabels: string[];
  }>(() => {
    if (state.pages.length === 0) return { counts: [], weekLabels: [] };
    const WEEKS = 26;
    const today = new Date(now);
    // BUG-T5-oncall-roster-3: anchor on LOCAL week start (Sunday), not
    // UTC. The rest of the file uses local date math; a UTC anchor
    // here shifts the bucket boundary by up to 24h for users west of
    // UTC, so the same page can land in different weekly buckets
    // across runs and the week-over-week trend is off by one for
    // non-UTC users.
    // BUG-T5-oncall-roster-4: step back via `setDate(-N)` rather than
    // subtracting `N * 86_400_000` ms. The ms-arithmetic ignores DST
    // transitions — across a spring-forward / fall-back boundary the
    // anchor lands 1h off the local midnight and `setHours(0,0,0,0)`
    // can pull it back to the *previous* day, shifting all 26 buckets.
    // Anchor at today - (WEEKS-1) weeks so bucket WEEKS-1 starts on the
    // Sunday of the CURRENT week. The prior `- WEEKS * 7` anchor left the
    // current partial week without a bucket of its own — the scan-down
    // catch-all below then merged it into the last full week's bucket, so
    // the final chart point held up to ~13 days of pages. That inflated
    // point skewed Mann-Kendall toward "trending up" and could fabricate
    // a CUSUM "regime up" at the window's end on every render.
    const anchor = new Date(today);
    anchor.setDate(today.getDate() - (WEEKS - 1) * 7);
    const weekStart = new Date(anchor);
    weekStart.setDate(anchor.getDate() - anchor.getDay());
    weekStart.setHours(0, 0, 0, 0);
    const ts = state.pages
      .map((p) => new Date(p.ts).getTime())
      .filter((t) => Number.isFinite(t) && t >= weekStart.getTime());
    if (ts.length === 0) return { counts: [], weekLabels: [] };
    const counts = new Array(WEEKS).fill(0) as number[];
    const labels: string[] = [];
    // BUG-T5-oncall-roster-5: build labels AND bucket boundaries via
    // setDate(), not via `weekStart.getTime() + w * 7 * 86_400_000`. A
    // DST transition inside the 26-week window puts the calendar a
    // single hour off, which is enough to shift labels onto the wrong
    // day (when a transition happens near midnight) and to mis-bucket
    // pages whose timestamps land in the hour the clocks jumped.
    const bucketStarts: number[] = [];
    for (let w = 0; w < WEEKS; w++) {
      const start = new Date(weekStart);
      start.setDate(weekStart.getDate() + w * 7);
      bucketStarts.push(start.getTime());
      labels.push(`${start.getMonth() + 1}/${String(start.getDate()).padStart(2, "0")}`);
    }
    for (const t of ts) {
      // Linear scan is fine for 26 buckets; binary-search wins nothing.
      let bucket = -1;
      for (let w = WEEKS - 1; w >= 0; w--) {
        if (t >= bucketStarts[w]) {
          bucket = w;
          break;
        }
      }
      if (bucket >= 0 && bucket < WEEKS) counts[bucket] += 1;
    }
    // Trim buckets BEFORE the first recorded page. They are "we weren't
    // using the tool yet", not "zero pages happened" — but the fixed
    // 26-entry array emitted them as genuine observations. Two consequences:
    // the `counts.length < 5` / `< 4` guards below could never fire (length
    // was only ever 0 or 26), and Mann-Kendall over ~21 structural zeros
    // followed by real data reported a significant UPWARD trend even when
    // paging was perfectly flat — a brand-new roster at a constant 2
    // pages/week rendered the red "trending up significantly · p=0.022"
    // chip. CUSUM likewise fired a "regime up" at the adoption point.
    // `kanban-client.tsx` anchors its weekly series the same way.
    const firstIdx = counts.findIndex((c) => c > 0);
    if (firstIdx > 0) {
      return { counts: counts.slice(firstIdx), weekLabels: labels.slice(firstIdx) };
    }
    return { counts, weekLabels: labels };
  }, [state.pages, now]);

  // Without the week still running: its few days so far would look like a fall.
  const fullWeekCounts = useMemo(
    () => weeklyPageSeries.counts.slice(0, -1),
    [weeklyPageSeries.counts]
  );

  const pageTrend = useMemo(
    () => (enoughData(fullWeekCounts.length, "trend") ? mannKendall(fullWeekCounts) : null),
    [fullWeekCounts]
  );

  const pageChangepoints = useMemo<CausalAnnotationData[]>(() => {
    if (!enoughData(fullWeekCounts.length, "changePoint")) return [];
    return changePoints(fullWeekCounts).map((cp) => ({
      x: weeklyPageSeries.weekLabels[cp.index] ?? String(cp.index),
      label: `Paging ${cp.direction}`,
      detail: `Pages a week ${changeText(cp)} from ${
        weeklyPageSeries.weekLabels[cp.index] ?? `week ${cp.index + 1}`
      }.`,
      confidence: changeConfidence(cp),
    }));
  }, [fullWeekCounts, weeklyPageSeries.weekLabels]);

  const pagingChartData = useMemo(
    () =>
      weeklyPageSeries.counts.map((c, i) => ({
        week: weeklyPageSeries.weekLabels[i] ?? String(i),
        pages: c,
      })),
    [weeklyPageSeries.counts, weeklyPageSeries.weekLabels]
  );

  const promptDay = todayLocalISO(new Date(now));
  const promptConfig = useMemo(
    () => ({
      toolName: "On-Call Roster",
      prompts: generateOncallRosterPrompts({
        shifts: state.shifts.map((s) => ({
          person: s.person,
          startDate: s.startDate,
          endDate: s.endDate,
          pageCount: load.byShift[s.id].pages,
          started: load.byShift[s.id].started,
          description: s.description,
        })),
        today: promptDay,
        people: load.people,
        team,
        expectedPagesPerWeek: state.expectedPagesPerWeek,
        weekly: load.weekly,
        totalPagesThisMonth: pagesThisMonth,
        topPagedPerson,
      }),
    }),
    [
      state.shifts,
      state.expectedPagesPerWeek,
      load,
      team,
      promptDay,
      pagesThisMonth,
      topPagedPerson,
    ]
  );

  return (
    <ToolPageWrapper
      toolId="oncall-roster"
      title="On-Call Roster & Burnout"
      description="Track rotations, log pages against the active shift, and surface burnout risk through a per-shift heatmap."
      category="Incidents & Reliability"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="oncall-roster"
          csvData={{
            headers: ["Person", "Start", "End", "Pages", "Description"],
            rows: sortedShifts.map((s) => [
              s.person,
              s.startDate,
              s.endDate,
              load.byShift[s.id].pages,
              s.description ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      <KpiGrid cols={4} gap="lg">
        <StatCard
          variant="compact"
          icon={User}
          label="Active shift"
          value={
            <>
              {active?.person ?? "—"}
              <PagerWith shift={active} />
            </>
          }
          hint={active ? `${active.startDate} → ${active.endDate}` : "no coverage"}
          tone={active ? "success" : "warning"}
        />
        <StatCard
          variant="compact"
          icon={Phone}
          label="Pages (30d)"
          value={
            <>
              {pagesThisMonth}
              <TallyStrokes count={pagesThisMonth} className="mt-2" />
            </>
          }
          tone={pagesThisMonth > 10 ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          icon={AlertTriangle}
          label="Pages per 7 days on call"
          value={
            <>
              {teamRate === null ? "—" : teamRate.toFixed(1)}
              <RateGauge rate={teamRate} />
            </>
          }
          hint={teamHint(load, state.expectedPagesPerWeek)}
          tone={team.band === "risk" ? "danger" : team.band === "heavy" ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          icon={Flame}
          art={topPagedPerson ? PAGER_RINGS : undefined}
          label="Top-paged person"
          value={topPagedPerson ?? "—"}
          hint={
            topPagedPerson
              ? `${plural(topPages, "page")}${topPaged.length > 1 ? " each" : ""}`
              : "no pages logged"
          }
        />
      </KpiGrid>

      <SectionCard title="Capacity expectation" icon={Phone} titleSize="lg" className="mb-6">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] items-start gap-4">
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div>
              <Label htmlFor="oncall-expected-pages" className="text-xs text-sub mb-1 block">
                Expected pages per week
              </Label>
              <ExpectedPagesInput
                id="oncall-expected-pages"
                value={state.expectedPagesPerWeek}
                commit={(next) => setState((s) => ({ ...s, expectedPagesPerWeek: next }))}
              />
            </div>
          </ReadyFieldset>
          <p className="text-xs text-sub max-w-prose">
            The team&apos;s expected paging load. The Pages per 7 days on call tile sets it beside
            what the team got in the last {RECENT_WEEKS} weeks, a baseline for the capacity-planning
            conversation.
          </p>
        </div>
      </SectionCard>

      {pageTrend && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {pageTrend.significant ? (
            <span
              className={`${CHIP} ${
                pageTrend.trend === "up"
                  ? "[--note:var(--pigment-danger)]"
                  : "[--note:var(--pigment-success)]"
              }`}
            >
              <TrendArrow trend={pageTrend.trend === "up" ? "up" : "down"} className="mr-0" />
              Weekly paging volume trending {pageTrend.trend} significantly
              <span className="text-sub">· {pText(pageTrend.pValue, 3)}</span>
            </span>
          ) : (
            <span className={`${CHIP} [--note:var(--card)]`}>
              <TrendArrow trend="none" className="mr-0" />
              Weekly paging trend: no significant change
            </span>
          )}
          {pageChangepoints.length > 0 && (
            <span className={`${CHIP} [--note:var(--pigment-warning)]`}>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              {pageChangepoints.map((c) => c.detail.replace(/\.$/, "")).join("; ")}
            </span>
          )}
        </div>
      )}

      {pagingChartData.length > 1 && (
        <SectionCard title="Paging frequency by week" icon={Phone} titleSize="lg" className="mb-6">
          <div className="h-44 -mx-2">
            <PagingFrequencyChart data={pagingChartData} changepoints={pageChangepoints} />
          </div>
          <p className="text-xs text-sub mt-2">
            Pages aggregated by week.
            {pageChangepoints.length > 0 &&
              ` Dashed lines mark lasting changes. ${pageChangepoints.map((c) => c.detail).join(" ")}`}
          </p>
        </SectionCard>
      )}

      <div className="mb-6 grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <SectionCard title="Add shift" icon={Plus} titleSize="lg">
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <form
              ref={shiftForm.formRef}
              onSubmit={shiftForm.submit}
              noValidate
              className="space-y-3"
            >
              <Field label="Person" required error={shiftErrors.person}>
                {(props) => (
                  <Input
                    {...props}
                    value={shiftDraft.person}
                    onChange={(e) => shiftForm.update({ person: e.target.value })}
                    placeholder="e.g. @aalvarez"
                    className="bg-surface border-border"
                  />
                )}
              </Field>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
                <Field label="Start date" required error={shiftErrors.startDate}>
                  {(props) => (
                    <Input
                      {...props}
                      type="date"
                      value={shiftDraft.startDate}
                      onChange={(e) => pickStart(e.target.value)}
                      className="bg-surface border-border font-data"
                    />
                  )}
                </Field>
                <Field label="End date" required error={shiftErrors.endDate}>
                  {(props) => (
                    <Input
                      {...props}
                      type="date"
                      value={shiftDraft.endDate}
                      onChange={(e) => updateEnd({ endDate: e.target.value })}
                      className="bg-surface border-border font-data"
                    />
                  )}
                </Field>
              </div>
              <Field label="Description (optional)">
                {(props) => (
                  <Textarea
                    {...props}
                    value={shiftDraft.description}
                    onChange={(e) => shiftForm.update({ description: e.target.value })}
                    placeholder="Notes about this shift (handover, expected events…)"
                    rows={2}
                    className="bg-surface border-border resize-none text-xs"
                  />
                )}
              </Field>
              <Button type="submit" className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full">
                <Plus className="w-4 h-4" aria-hidden="true" /> Add shift
              </Button>
            </form>
          </ReadyFieldset>
        </SectionCard>

        <SectionCard title="Log a page" icon={Phone} titleSize="lg">
          {!active ? (
            <div className="flex items-center gap-3">
              {/* With no shift at all, the empty state below has him. */}
              {state.shifts.length > 0 && (
                <AmrStill picture={AMR_NEEDS_AN_OWNER} size="sm" decorative />
              )}
              <p className="min-w-0 text-xs text-sub italic">
                No active shift covers right now. Add a shift covering today before logging pages.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {onCall.length === 1 ? (
                <p className="text-xs text-sub">
                  Page will be assigned to{" "}
                  <span className="text-accent font-data [overflow-wrap:anywhere]">
                    {active.person}
                  </span>{" "}
                  ({active.startDate} → {active.endDate}).
                </p>
              ) : (
                <Field label="Assign the page to" hint={recipientHint(onCall)} required>
                  {(props) => (
                    <select
                      {...props}
                      className={RECIPIENT_SELECT_CLASS}
                      value={recipient?.id ?? ""}
                      onChange={(e) => setPageDraft((d) => ({ ...d, shiftId: e.target.value }))}
                    >
                      {onCall.map((s) => (
                        <option key={s.id} value={s.id}>
                          {shiftLabel(s)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <div>
                <Label htmlFor="oc-page-sev" className="text-xs text-sub">
                  Severity
                </Label>
                <Select
                  value={pageDraft.severity}
                  onValueChange={(v) => setPageDraft((d) => ({ ...d, severity: v as Severity }))}
                >
                  <SelectTrigger id="oc-page-sev" className="bg-surface border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SEVERITY_LABEL) as Severity[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {SEVERITY_LABEL[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="oc-page-desc" className="text-xs text-sub">
                  Description (optional)
                </Label>
                <Textarea
                  id="oc-page-desc"
                  value={pageDraft.description}
                  onChange={(e) => setPageDraft((d) => ({ ...d, description: e.target.value }))}
                  placeholder="What was paged? Any false-positive note?"
                  rows={2}
                  className="bg-surface border-border resize-none text-xs"
                />
              </div>
              <Button
                onClick={logPage}
                className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full"
              >
                <Phone className="w-4 h-4" aria-hidden="true" /> Log page
              </Button>
            </div>
          )}
        </SectionCard>
      </div>

      {state.shifts.length === 0 ? (
        <EmptyState picture={AMR_PLAN_AHEAD} icon={Calendar}>
          No shifts yet. Add an oncall shift above to start tracking pages and burnout signals.
        </EmptyState>
      ) : (
        <SectionCard
          title="Rotation calendar (burnout heatmap)"
          icon={Calendar}
          titleSize="lg"
          className="mb-6"
        >
          <p className="text-xs text-sub mb-3">
            Each shift is colored by pages per 7 days on call, so short and long shifts compare
            fairly. Green &lt; 3 · amber 3-5 · red &gt; 5. Planned shifts have no color, and amber
            and red need at least {MIN_PAGES_TO_JUDGE} pages.
          </p>
          <RotaLanes shifts={sortedShifts} byShift={load.byShift} today={day} />
          <div className="@container space-y-2">
            {sortedShifts.map((s) => {
              const own = load.byShift[s.id];
              return (
                <div
                  key={s.id}
                  data-testid={`shift-${s.id}`}
                  className={`p-3 rounded-md border ${burnoutClasses(own.band)} flex flex-wrap items-start gap-3 @md:flex-nowrap`}
                >
                  <PersonBadge name={s.person} />
                  <div className="min-w-0 flex-1">
                    {/* As high as the badge, so that the name stands beside its middle. */}
                    <div className="flex min-h-9 flex-wrap content-center items-center gap-x-2 gap-y-0.5">
                      {/* An email address has no space to wrap at. */}
                      <span className="min-w-0 text-sm font-semibold text-text [overflow-wrap:anywhere]">
                        {s.person}
                      </span>
                      <span className="text-xs font-data text-sub">
                        {s.startDate} → {s.endDate}
                      </span>
                      {active?.id === s.id && (
                        <Badge
                          variant="outline"
                          className="bg-success/15 text-success border-success/40 text-xs"
                        >
                          ACTIVE
                        </Badge>
                      )}
                    </div>
                    {s.description && (
                      <p className="text-xs text-sub whitespace-pre-wrap break-words">
                        {s.description}
                      </p>
                    )}
                  </div>
                  {/* On a phone a line of its own under the name, which needs the width. */}
                  <div className="order-1 flex w-full flex-wrap items-baseline gap-x-2 @md:order-none @md:block @md:w-auto @md:shrink-0 @md:text-right">
                    {(own.started || own.pages > 0) && (
                      <>
                        <div className="font-data text-lg leading-tight">{own.pages}</div>
                        <div className="text-xs opacity-70">
                          {own.pages === 1 ? "page" : "pages"}
                        </div>
                      </>
                    )}
                    {!own.started ? (
                      <div className="text-xs text-sub">
                        {hasDates(s) ? "Planned" : "Check the dates"}
                      </div>
                    ) : own.band === "unclear" ? (
                      <div className="text-xs text-sub">
                        in {own.days} {own.days === 1 ? "day" : "days"}, too few to judge
                      </div>
                    ) : (
                      <div className="text-xs font-data opacity-70">
                        {own.per7Days?.toFixed(1)} / 7 days
                      </div>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      focusBeside(e.currentTarget.parentElement, () =>
                        shiftForm.formRef.current?.querySelector("input")
                      );
                      removeShift(s.id);
                    }}
                    className="h-7 w-7 p-0 text-sub hover:text-danger"
                    aria-label={`Remove shift for ${s.person}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {personStats.length > 0 && (
        <SectionCard title="Per-person paging stats" icon={User} titleSize="lg" className="mb-6">
          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-xs min-w-full md:min-w-[480px]">
              <thead>
                <tr className="text-left text-sub border-b border-border">
                  <th className="py-2 pr-3">Person</th>
                  <th className="py-2 pr-3">Shifts</th>
                  <th className="py-2 pr-3">Days on call</th>
                  <th className="py-2 pr-3">Pages</th>
                  <th className="py-2 pr-3">Pages / shift</th>
                  <th className="py-2 pr-3">Pages / 7 days, last {RATE_WEEKS} weeks</th>
                </tr>
              </thead>
              <tbody>
                {personStats.map((p) => (
                  <tr key={p.person} className="border-b border-border">
                    <td className="py-2 pr-3 text-text">
                      <span className="flex items-center gap-2">
                        <PersonBadge name={p.person} className="h-7 w-7" />
                        {p.person}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-data">{shiftsText(p)}</td>
                    <td className="py-2 pr-3 font-data">{p.days > 0 ? p.days : "—"}</td>
                    <td className="py-2 pr-3 font-data">{p.shifts > 0 ? p.totalPages : "—"}</td>
                    <td className="py-2 pr-3 font-data">
                      {p.shifts > 0 ? (p.totalPages / p.shifts).toFixed(2) : "—"}
                    </td>
                    <td className="py-2 pr-3 font-data">
                      {p.shifts === 0 ? (
                        "—"
                      ) : p.per7Days === null || p.band === "unclear" ? (
                        <span className="font-sans text-sub">
                          {p.per7Days === null
                            ? `No shift in the last ${RATE_WEEKS} weeks`
                            : "Too few to judge"}
                        </span>
                      ) : (
                        <span className="flex items-center gap-3">
                          <Badge variant="outline" className={burnoutClasses(p.band)}>
                            {p.per7Days.toFixed(2)}
                          </Badge>
                          {p.band && <RateMeter rate={p.per7Days} band={p.band} />}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {state.pages.length > 0 && (
        <SectionCard title="Recent pages" icon={Phone} titleSize="lg">
          <ul className="@container space-y-2 max-h-72 overflow-y-auto pr-2">
            {[...state.pages]
              .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())
              .slice(0, 30)
              .map((p) => {
                const shift = state.shifts.find((s) => s.id === p.shiftId);
                return (
                  <li
                    key={p.id}
                    className="flex items-start gap-2 text-xs p-2 rounded-md border border-border bg-bg"
                  >
                    <span className="flex shrink-0 flex-col items-center gap-x-2 @md:flex-row">
                      <InkArt
                        drawing={PAGE_BELLS[p.severity]}
                        still
                        rich
                        className="-my-1 h-8 w-8 shrink-0"
                      />
                      <Badge
                        variant="outline"
                        className={`${SEVERITY_BADGE[p.severity]} font-data shrink-0`}
                      >
                        {SEVERITY_LABEL[p.severity]}
                      </Badge>
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-text font-data">
                          {new Date(p.ts).toLocaleString()}
                        </span>
                        <span className="text-sub">→</span>
                        <span className="min-w-0 text-accent">{shift?.person ?? "(unknown)"}</span>
                      </div>
                      {p.description && (
                        <p className="text-sub mt-0.5 whitespace-pre-wrap break-words">
                          {p.description}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      data-remove-row
                      onClick={(e) =>
                        removeFocusedRow(
                          e.currentTarget,
                          () => removePage(p.id),
                          () => document.getElementById("oc-page-desc")
                        )
                      }
                      className="h-6 w-6 p-0 text-sub hover:text-danger"
                      aria-label="Remove page"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
          </ul>
        </SectionCard>
      )}
    </ToolPageWrapper>
  );
}
