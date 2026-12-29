"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { Gauge, type GaugeBand } from "@/components/ink/gauge";
import { Meter } from "@/components/ink/meter";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { SectionCard } from "@/components/shared/section-card";
import { ChartCard } from "@/components/shared/chart-card";
import { AmrBeside } from "@/components/shared/amr-still";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDraftDay, useToday } from "@/hooks/use-today";
import { Plus, Pencil, Trash2, Target, AlertTriangle } from "lucide-react";
import {
  budgetHistory,
  budgetMinutes,
  budgetState,
  budgetStatus,
  incidentText,
  minutesText,
  outlookText,
  rateText,
  targetPercent,
  weeklyTrend,
  windowOf,
  WINDOW_DAYS_MAX,
  type BudgetStatus,
} from "@/lib/slo/budget";
import { generateSloPrompts } from "@/lib/ai-prompts/slo-builder";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { SloDefinition, SloBurn } from "@/lib/stores/workspace-types";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { SLO_ACTIONS } from "@/lib/history/event-actions";
import { AMR_RISK_SIGN } from "@/lib/mascot/pictures/risk-sign";
import { formatDate, todayLocalISO } from "@/lib/utils/formatters";
import { editedOver } from "@/lib/utils/edited-over";
import { focusSoon } from "@/lib/utils/focus-soon";
import { hasErrors, type FormErrors as FieldErrors } from "@/lib/utils/form";
import { sameStored } from "@/lib/utils/put-back";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { typedNumber, typedUpTo } from "@/lib/utils/typed-number";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { focusAfterRemoval } from "../sprint-goal/focus";
import { BudgetCandle } from "./budget-candle";
import { budgetChartText } from "./chart-text";

// Recharts loads with the chart, not the page; ChartCard's fixed-height box
// reserves the space while it does.
const BudgetUsedChart = dynamic(
  part(() => import("./charts").then((m) => m.BudgetUsedChart)),
  {
    ssr: false,
  }
);

interface SloState {
  slos: SloDefinition[];
  burns: SloBurn[];
}

const DEFAULT_STATE: SloState = { slos: [], burns: [] };

/** How each tone of an SLO's label looks (lib/slo/budget budgetStatus). */
const TONE_LOOK: Record<BudgetStatus["tone"], { card: string; value: string; bar: string }> = {
  danger: { card: "border-danger/40 bg-danger/5", value: "text-danger", bar: "bg-danger" },
  warning: { card: "border-warning/40 bg-warning/5", value: "text-warning", bar: "bg-warning" },
  good: { card: "border-border bg-surface", value: "text-success", bar: "bg-success" },
  neutral: { card: "border-border bg-surface", value: "text-text", bar: "bg-accent" },
};

const SB_ID = "sloBuilder:current"; // MUST match SB_ID in slo-builder.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// SLO/burn writes round-trip into the UI. Drop-in [state, setState].
function useSloBuilder(): [SloState, (u: SloState | ((p: SloState) => SloState)) => void] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.sloBuilders ?? []).find((d) => d.id === SB_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertSloBuilder);
  const state: SloState = doc ? { slos: doc.slos, burns: doc.burns } : DEFAULT_STATE;
  const setState = (u: SloState | ((p: SloState) => SloState)) => {
    const cur = (useWorkspaceStore.getState().sloBuilders ?? []).find((d) => d.id === SB_ID);
    const curState: SloState = cur ? { slos: cur.slos, burns: cur.burns } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: SB_ID, slos: next.slos, burns: next.burns });
  };
  return [state, setState];
}

interface SloDraft {
  name: string;
  sliDescription: string;
  targetPct: string; // user types %, store /100
  windowDays: string;
  description: string;
}
/** The two fields the budget line reads. */
type BudgetField = "targetPct" | "windowDays";
function makeSloDraft(): SloDraft {
  return {
    name: "",
    sliDescription: "",
    targetPct: "99.9",
    windowDays: "30",
    description: "",
  };
}

/** An SLO's settings as its edit form shows them: the target and window the page reads. */
const sloDraftFrom = (slo: SloDefinition): SloDraft => ({
  name: slo.name,
  sliDescription: slo.sliDescription,
  targetPct: String(targetPercent(slo.target)),
  windowDays: String(windowOf(slo)),
  description: slo.description ?? "",
});

/** A percentage box's number: "99,999" is five nines, not ninety-nine thousand. */
const typedPct = (text: string): number => typedUpTo(text, 100);

/** What a draft without errors is saved as. */
type SloSettings = Omit<SloDefinition, "id">;
const sloSettings = (d: SloDraft): SloSettings => ({
  name: d.name.trim(),
  sliDescription: d.sliDescription.trim(),
  target: Math.min(1, Math.max(0, typedPct(d.targetPct) / 100)),
  windowDays: Math.floor(typedNumber(d.windowDays)),
  description: d.description.trim() || undefined,
});

interface BurnDraft {
  sloId: string;
  date: string;
  errorMinutes: string;
  /** Of the requests (or users) in those minutes, how many failed: 100 is a full outage. */
  sharePct: string;
}
function makeBurnDraft(defaultSloId: string): BurnDraft {
  return {
    sloId: defaultSloId,
    date: todayLocalISO(),
    errorMinutes: "",
    sharePct: "100",
  };
}

type SloField = Exclude<keyof SloDraft, "description">;

/**
 * Why a draft SLO can't be saved yet, by field (empty when it's valid).
 * "Add SLO" used to return silently on any of these, and a blank target
 * parsed as `Number("") === 0`, i.e. a 0 % SLO.
 */
function sloFieldErrors(d: SloDraft): FieldErrors<SloField> {
  const errors: FieldErrors<SloField> = {};
  if (!d.name.trim()) errors.name = "Name is required.";
  if (!d.sliDescription.trim()) errors.sliDescription = "SLI description is required.";
  if (draftTargetPct(d) === null) {
    errors.targetPct = "Target must be a percentage from 0 to 100, e.g. 99.9.";
  }
  if (draftWindowDays(d) === null) {
    errors.windowDays = `Window must be from 1 to ${WINDOW_DAYS_MAX} days.`;
  }
  return errors;
}

/** The same, one message per problem, for the list above "Add SLO". */
function sloDraftErrors(d: SloDraft): string[] {
  const { name, sliDescription, targetPct, windowDays } = sloFieldErrors(d);
  return [name, sliDescription, targetPct, windowDays].filter((m): m is string => Boolean(m));
}

/** The draft's target as a percentage from 0 to 100, or null while it isn't one. */
function draftTargetPct(d: SloDraft): number | null {
  const target = typedPct(d.targetPct);
  return d.targetPct.trim() && Number.isFinite(target) && target >= 0 && target <= 100
    ? target
    : null;
}

/** The draft's window in days (1 to WINDOW_DAYS_MAX), or null while it isn't one. */
function draftWindowDays(d: SloDraft): number | null {
  const windowDays = typedNumber(d.windowDays);
  return d.windowDays.trim() && windowDays >= 1 && windowDays <= WINDOW_DAYS_MAX
    ? windowDays
    : null;
}

/**
 * Why a draft burn can't be logged yet. A blank "Error minutes" used to log
 * a 0-minute burn (`Number("") === 0`); invalid values were dropped silently.
 * One in the future, or in the year 0202, stayed in the log and never counted.
 */
function burnDraftErrors(d: BurnDraft, today: string): string[] {
  const errors: string[] = [];
  if (!d.sloId) errors.push("Pick an SLO.");
  if (!d.date) errors.push("Pick a date.");
  else if (d.date > today) errors.push("That day hasn't happened yet.");
  else if (d.date < "2000") errors.push("Check the year.");
  const minutes = typedNumber(d.errorMinutes);
  if (!d.errorMinutes.trim() || !Number.isFinite(minutes) || minutes < 0) {
    errors.push("Error minutes must be a number of 0 or more, e.g. 4.5.");
  }
  const share = typedPct(d.sharePct);
  if (!d.sharePct.trim() || !Number.isFinite(share) || share <= 0 || share > 100) {
    errors.push("Share failing must be a percentage above 0, up to 100.");
  }
  return errors;
}

/**
 * The budget a valid draft uses: 30 minutes with 20% of requests failing is
 * 6 minutes of a full outage. Logging the whole 30 would burn five times
 * what users lost.
 */
const draftBurnMinutes = (d: BurnDraft) =>
  Math.round(typedNumber(d.errorMinutes) * typedPct(d.sharePct) * 10) / 1000;

/**
 * The usual starting pair, offered as a preset that sets both fields, so
 * what the button names is what the form then holds. It replaced a
 * "Predicted: 43" chip from a constant predictor that kept the typed window
 * and back-derived the target from 43 minutes: 99.6 % on a 7-day window,
 * 100 % (no budget at all) on 60 days or more, 99.9 % over a typed 99.99.
 */
const SLO_PRESET = { targetPct: "99.9", windowDays: "30" } as const;

/** Minutes to one decimal, as the snapshot shows a budget; a budget too
 * small for that still reads as more than nothing. */
function minutesWords(min: number): string {
  return min > 0 && min < 0.05 ? "under 0.1" : min.toFixed(1);
}

/**
 * What the draft's target and window allow, as "Add SLO" would save them
 * (whole days): "Budget: 4.3 min over 30 days". Empty while either field
 * isn't valid yet.
 */
function draftBudgetWords(d: SloDraft): { text: string; none: boolean } {
  const targetPct = draftTargetPct(d);
  const windowDays = draftWindowDays(d);
  if (targetPct === null || windowDays === null) return { text: "", none: false };
  const days = Math.floor(windowDays);
  const minutes = budgetMinutes({ target: targetPct / 100, windowDays: days });
  const text = `Budget: ${minutesWords(minutes)} min over ${days} ${days === 1 ? "day" : "days"}`;
  return minutes === 0
    ? { text: `${text}. A 100% target allows no errors at all.`, none: true }
    : { text, none: false };
}

const PRESET_LABEL = `Use ${SLO_PRESET.targetPct}% over ${SLO_PRESET.windowDays} days (${minutesWords(
  budgetMinutes({
    target: Number(SLO_PRESET.targetPct) / 100,
    windowDays: Number(SLO_PRESET.windowDays),
  })
)} min)`;

/** The share used from which an SLO is at risk: less than half of its budget is left. */
const AT_RISK_USED = 50;
/** A burn rate's dial goes to 3×, and turns amber at 1×, where the budget no longer lasts its window. */
const RATE_BANDS: readonly GaugeBand[] = [
  { to: 1, color: "var(--success)" },
  { to: 3, color: "var(--warning)" },
];

/** Burn events the log shows before "Show all". */
const BURN_LOG_ROWS = 10;

export function SloBuilderClient() {
  const [state, setState] = useSloBuilder();
  const [sloDraft, setSloDraft] = useState<SloDraft>(makeSloDraft);
  // Target and Window commit on blur. Until then this holds the text typed
  // in them, so the budget line follows each keystroke instead of showing
  // the last committed pair next to a field that says otherwise.
  const [typing, setTyping] = useState<Partial<Pick<SloDraft, BudgetField>>>({});
  const commitBudgetField = (field: BudgetField, v: string) => {
    setSloDraft((d) => ({ ...d, [field]: v }));
    setTyping((t) => {
      const rest = { ...t };
      delete rest[field];
      return rest;
    });
  };
  const [burnDraft, setBurnDraft] = useState<BurnDraft>(() => makeBurnDraft(""));
  // Validation shows after the first failed submit, then tracks the draft
  // live so each message clears as soon as its field is fixed: cleared only
  // on leaving the field, it moved Add SLO away from the press that left it.
  const [sloTried, setSloTried] = useState(false);
  const [burnTried, setBurnTried] = useState(false);
  const sloErrors = sloTried ? sloDraftErrors({ ...sloDraft, ...typing }) : [];
  const { log } = useHistoryLogger("slo-builder");
  const today = useToday();
  const burnErrors = burnTried ? burnDraftErrors(burnDraft, today) : [];
  useDraftDay(
    { draft: burnDraft, update: (patch) => setBurnDraft((b) => ({ ...b, ...patch })) },
    "date",
    today
  );
  const [allBurns, setAllBurns] = useState(false);

  // When the SLO list changes (or starts empty), make sure the burn-draft has
  // a valid sloId selected — otherwise the Select renders unbound.
  // Functional setState reads `b.sloId` synchronously so we don't need to
  // depend on it here (depending on it just churns the effect on every typing-
  // induced re-render that doesn't change the SLO list).
  useEffect(() => {
    setBurnDraft((b) => {
      if (state.slos.length === 0) {
        return b.sloId === "" ? b : { ...b, sloId: "" };
      }
      if (state.slos.some((s) => s.id === b.sloId)) return b;
      return { ...b, sloId: state.slos[0].id };
    });
  }, [state.slos]);

  const addSlo = () => {
    if (sloDraftErrors(sloDraft).length > 0) {
      setSloTried(true);
      return;
    }
    const slo: SloDefinition = { id: crypto.randomUUID(), ...sloSettings(sloDraft) };
    setState((s) => ({ ...s, slos: [...s.slos, slo] }));
    log(SLO_ACTIONS.SLO_ADDED, {
      sloId: slo.id,
      name: slo.name,
      target: slo.target,
      windowDays: slo.windowDays,
      sliDescription: slo.sliDescription,
      description: slo.description,
    });
    setSloDraft(makeSloDraft());
    setSloTried(false);
  };

  const [editing, setEditing] = useState<string | null>(null);
  const sloListRef = useRef<HTMLDivElement>(null);
  const closeEditor = (id: string) => {
    setEditing(null);
    focusSoon(() => document.getElementById(editButtonId(id)));
  };
  // The burns stay with the SLO: everything the page works out from them
  // reads the new target and window from here on. Only what was changed in
  // the form is written, so a target stored to more digits than the box
  // shows isn't rounded by an edit of the name.
  const saveSlo = (shown: SloDefinition, settings: SloSettings) => {
    const opened = sloSettings(sloDraftFrom(shown));
    const fields = (Object.keys(settings) as (keyof SloSettings)[]).filter(
      (k) => !sameStored(opened[k], settings[k])
    );
    closeEditor(shown.id);
    if (fields.length === 0) return;
    setState((s) => ({
      ...s,
      slos: s.slos.map((x) =>
        x.id === shown.id ? editedOver(x, { ...shown, ...opened }, { ...shown, ...settings }) : x
      ),
    }));
    log(SLO_ACTIONS.SLO_UPDATED, { sloId: shown.id, name: settings.name, fields });
  };

  // Undo puts the SLO back with its burns, at its old place in the list, and
  // leaves alone whatever was added in the meantime.
  const removeSlo = (id: string) => {
    const index = state.slos.findIndex((s) => s.id === id);
    if (index < 0) return;
    const removed = state.slos[index];
    const burns = state.burns.filter((b) => b.sloId === id);
    undoable({
      label: `Deleted “${removed.name}”`,
      ...(burns.length > 0
        ? {
            description: `With its ${burns.length} burn ${burns.length === 1 ? "event" : "events"}.`,
          }
        : {}),
      apply: () =>
        setState((s) => ({
          slos: s.slos.filter((x) => x.id !== id),
          burns: s.burns.filter((b) => b.sloId !== id),
        })),
      revert: () =>
        setState((s) => ({
          slos: [...s.slos.slice(0, index), removed, ...s.slos.slice(index)],
          burns: [...s.burns, ...burns],
        })),
    });
    log(SLO_ACTIONS.SLO_REMOVED, {
      sloId: id,
      name: removed.name,
      description: removed.description,
    });
  };

  const removeBurn = (burn: SloBurn, sloName: string) => {
    removeWithUndo<SloBurn>({
      label: `Deleted ${minutesText(burn.errorMinutes)} from “${sloName}”`,
      update: (fn) => setState((s) => ({ ...s, burns: fn(s.burns) })),
      match: (b) => b.id === burn.id,
    });
    log(SLO_ACTIONS.BURN_REMOVED, { burnId: burn.id, sloId: burn.sloId, sloName });
  };

  const addBurn = () => {
    if (burnDraftErrors(burnDraft, today).length > 0) {
      setBurnTried(true);
      return;
    }
    const minutes = draftBurnMinutes(burnDraft);
    const burn: SloBurn = {
      id: crypto.randomUUID(),
      sloId: burnDraft.sloId,
      date: burnDraft.date,
      errorMinutes: minutes,
    };
    setState((s) => ({ ...s, burns: [...s.burns, burn] }));
    const slo = state.slos.find((s) => s.id === burn.sloId);
    log(SLO_ACTIONS.BURN_LOGGED, {
      burnId: burn.id,
      sloId: burn.sloId,
      sloName: slo?.name,
      date: burn.date,
      errorMinutes: burn.errorMinutes,
    });
    setBurnDraft((b) => ({ ...b, errorMinutes: "", sharePct: "100" }));
    setBurnTried(false);
  };

  // Per-SLO snapshot (lib/slo/budget): the budget, what the rolling window
  // has used, how fast it is going and what happens next.
  const sloRows = useMemo(
    () =>
      state.slos.map((slo) => {
        const budget = budgetState(slo, state.burns, today);
        return {
          slo,
          state: budget,
          budget: budget.budget,
          consumed: budget.used,
          remainingPct: budget.leftPct,
          status: budgetStatus(budget),
          outlook: outlookText(budget, formatDate),
          incident: incidentText(budget, formatDate),
          trend: weeklyTrend(slo.id, state.burns, today),
        };
      }),
    [state.slos, state.burns, today]
  );

  const history = useMemo(
    () => budgetHistory(state.slos, state.burns, today),
    [state.slos, state.burns, today]
  );
  const chartedSlos = state.slos.filter((s) => budgetMinutes(s) > 0);
  const chartText = budgetChartText(history, chartedSlos, formatDate);

  const burnLog = useMemo(() => {
    const names = new Map(state.slos.map((s) => [s.id, s.name]));
    return state.burns
      .filter((b) => names.has(b.sloId))
      .map((burn) => ({ burn, sloName: names.get(burn.sloId) as string }))
      .sort((a, b) => b.burn.date.localeCompare(a.burn.date));
  }, [state.slos, state.burns]);
  const burnRows = allBurns ? burnLog : burnLog.slice(0, BURN_LOG_ROWS);
  /** The longest burn in the whole log: every row's bar is drawn on its scale. */
  const longestBurn = burnLog.reduce((max, { burn }) => Math.max(max, burn.errorMinutes || 0), 0);

  const budgetPreview = draftBudgetWords({ ...sloDraft, ...typing });

  const promptConfig = useMemo(
    () => ({
      toolName: "SLO & Error Budget Builder",
      prompts: generateSloPrompts({
        slos: sloRows.map(({ slo, budget, consumed, remainingPct, state: b, ...r }) => ({
          name: slo.name,
          target: slo.target,
          windowDays: windowOf(slo),
          errorBudgetMinutes: budget,
          consumedMinutes: consumed,
          remainingPct,
          status: r.status.label,
          burnRate: rateText(b.recent.rate),
          outlook: [r.outlook, r.incident].filter(Boolean).join(" ") || null,
          sliDescription: slo.sliDescription,
          description: slo.description,
        })),
      }),
    }),
    [sloRows]
  );

  const alerts = sloRows.filter((r) => r.status.alert);

  return (
    <ToolPageWrapper
      toolId="slo-builder"
      title="SLO & Error Budget Builder"
      description="Define SLO targets, log burn events, and watch the rolling error-budget consumption per service-level objective."
      category="Engineering Excellence"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="slo-builder"
          csvData={{
            headers: [
              "SLO",
              "Target (%)",
              "Window (days)",
              "SLI",
              "Budget (min)",
              "Consumed (min)",
              "Remaining %",
              "Description",
              "Burn rate (last 7 days)",
              "Runs out on",
            ],
            rows: sloRows.map(({ slo, budget, consumed, remainingPct, state: b }) => [
              slo.name,
              // E08: the percentage, as the header says, not the stored ratio
              // (99.99 % is 0.9998999999999999).
              targetPercent(slo.target),
              windowOf(slo),
              slo.sliDescription,
              budget.toFixed(2),
              consumed.toFixed(2),
              remainingPct.toFixed(2),
              slo.description ?? "",
              b.recent.rate === null ? "" : b.recent.rate.toFixed(2),
              b.runsOutOn ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      {alerts.length > 0 && (
        <CalloutAlert
          tone={alerts.some((r) => r.status.tone === "danger") ? "danger" : "warning"}
          icon={null}
          className="mb-4"
        >
          <AmrBeside picture={AMR_RISK_SIGN} size="xs">
            <strong>Error budget alert:</strong>{" "}
            {alerts
              .map(({ slo, remainingPct, state: b }) =>
                b.burned
                  ? `${slo.name} (BURNED)`
                  : b.runsOutOn
                    ? `${slo.name} (${remainingPct.toFixed(0)}% left, runs out around ${formatDate(b.runsOutOn)})`
                    : `${slo.name} (no error budget)`
              )
              .join(", ")}
          </AmrBeside>
        </CalloutAlert>
      )}

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <SectionCard title="Define an SLO" icon={Plus} titleSize="lg" gateUntilHydrated>
          <div className="space-y-3">
            <div>
              <Label htmlFor="slo-name" className="text-xs text-sub">
                Name
              </Label>
              <Input
                id="slo-name"
                value={sloDraft.name}
                onChange={(e) => setSloDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="checkout-availability"
                className="bg-surface border-border"
              />
            </div>
            <div>
              <Label htmlFor="slo-sli" className="text-xs text-sub">
                SLI description
              </Label>
              <Input
                id="slo-sli"
                value={sloDraft.sliDescription}
                onChange={(e) => setSloDraft((d) => ({ ...d, sliDescription: e.target.value }))}
                placeholder="Successful HTTP 2xx responses to /checkout"
                className="bg-surface border-border"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <NumericField
                id="slo-target"
                label="Target (%)"
                value={sloDraft.targetPct}
                onChange={(v) => commitBudgetField("targetPct", v)}
                onTyping={(v) => setTyping((t) => ({ ...t, targetPct: v }))}
                placeholder="99.9"
              />
              <NumericField
                id="slo-window"
                label="Window (days)"
                value={sloDraft.windowDays}
                onChange={(v) => commitBudgetField("windowDays", v)}
                onTyping={(v) => setTyping((t) => ({ ...t, windowDays: v }))}
                placeholder="30"
              />
            </div>
            {/* The budget the two fields allow, live, and a preset that sets
                both of them to the usual pair. */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                id="slo-budget-preview"
                aria-live="polite"
                className={`text-xs ${budgetPreview.none ? "text-warning" : "text-sub"}`}
              >
                {budgetPreview.text}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setSloDraft((d) => ({
                    ...d,
                    targetPct: SLO_PRESET.targetPct,
                    windowDays: SLO_PRESET.windowDays,
                  }))
                }
                className="h-auto max-w-full whitespace-normal py-1 md-fine:h-auto"
              >
                {PRESET_LABEL}
              </Button>
            </div>
            <div>
              <Label htmlFor="slo-desc" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="slo-desc"
                value={sloDraft.description}
                onChange={(e) => setSloDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="Why this SLO matters / who owns it..."
                rows={2}
                className="bg-surface border-border resize-none text-xs"
              />
            </div>
            <FormErrors id="slo-errors" errors={sloErrors} />
            <Button
              onClick={addSlo}
              aria-describedby={sloErrors.length > 0 ? "slo-errors" : undefined}
              className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add SLO
            </Button>
          </div>
        </SectionCard>

        <SectionCard title="Log a burn event" icon={AlertTriangle} titleSize="lg">
          {state.slos.length === 0 ? (
            <p className="text-sm text-sub">Define an SLO first to start logging burn events.</p>
          ) : (
            <div className="space-y-3">
              <div>
                <Label htmlFor="burn-slo" className="text-xs text-sub">
                  SLO
                </Label>
                <Select
                  value={burnDraft.sloId}
                  onValueChange={(v) => setBurnDraft((b) => ({ ...b, sloId: v }))}
                >
                  <SelectTrigger id="burn-slo" className="bg-surface border-border">
                    <SelectValue placeholder="Select an SLO" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.slos.map((slo) => (
                      <SelectItem key={slo.id} value={slo.id}>
                        {slo.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="burn-date" className="text-xs text-sub">
                    Date
                  </Label>
                  <Input
                    id="burn-date"
                    type="date"
                    value={burnDraft.date}
                    max={today}
                    onChange={(e) => setBurnDraft((b) => ({ ...b, date: e.target.value }))}
                    className="bg-surface border-border"
                  />
                </div>
                <NumericField
                  id="burn-minutes"
                  label="Error minutes"
                  value={burnDraft.errorMinutes}
                  onChange={(v) => setBurnDraft((b) => ({ ...b, errorMinutes: v }))}
                  onTyping={(v) => setBurnDraft((b) => ({ ...b, errorMinutes: v }))}
                  placeholder="e.g. 4.5"
                />
              </div>
              <NumericField
                id="burn-share"
                label="Share failing (%)"
                value={burnDraft.sharePct}
                onChange={(v) => setBurnDraft((b) => ({ ...b, sharePct: v }))}
                onTyping={(v) => setBurnDraft((b) => ({ ...b, sharePct: v }))}
                placeholder="100"
              />
              <p className="text-xs text-sub" aria-live="polite">
                {burnDraftErrors(burnDraft, today).length === 0 &&
                typedPct(burnDraft.sharePct) < 100
                  ? `Counts as ${minutesText(draftBurnMinutes(burnDraft))} of the budget.`
                  : "100% is a full outage. If only some requests failed, enter that share."}
              </p>
              <FormErrors id="burn-errors" errors={burnErrors} />
              <Button
                onClick={addBurn}
                aria-describedby={burnErrors.length > 0 ? "burn-errors" : undefined}
                className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Log burn
              </Button>
            </div>
          )}
        </SectionCard>
      </div>

      {sloRows.length > 0 && (
        <SectionCard title="SLO snapshot" icon={Target} titleSize="lg" className="mt-6">
          <div ref={sloListRef} className="space-y-3">
            {sloRows.map((row, at) => {
              const { slo, budget, consumed, remainingPct, status } = row;
              const { recent, average } = row.state;
              const fast = recent.rate !== null && recent.rate >= 1;
              const look = TONE_LOOK[status.tone];
              if (editing === slo.id) {
                return (
                  <SloEditor
                    key={slo.id}
                    slo={slo}
                    onSave={(settings) => saveSlo(slo, settings)}
                    onCancel={() => closeEditor(slo.id)}
                  />
                );
              }
              const { burned, noBudget } = row.state;
              const over = burned && (budget === 0 || consumed - budget >= 0.05);
              return (
                <div
                  key={slo.id}
                  data-slo
                  className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-lg border p-3 sm:gap-x-4 ${look.card}`}
                >
                  <BudgetCandle
                    left={remainingPct}
                    rate={recent.rate}
                    burned={burned}
                    none={noBudget}
                    className="h-14 sm:row-span-2 sm:h-24"
                  />
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-text break-words">{slo.name}</div>
                      <div className="text-xs text-sub mt-0.5 break-words">
                        SLI: {slo.sliDescription}
                      </div>
                      {slo.description && (
                        <div className="text-xs text-sub mt-1 italic break-words whitespace-pre-wrap">
                          {slo.description}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center">
                      <Button
                        id={editButtonId(slo.id)}
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditing(slo.id)}
                        aria-label={`Edit ${slo.name}`}
                        className="h-7 w-7 p-0 text-sub hover:text-text min-touch-coarse"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        data-remove-slo
                        onClick={() => {
                          removeSlo(slo.id);
                          focusAfterRemoval(sloListRef, "[data-remove-slo]", at, () =>
                            document.getElementById("slo-name")
                          );
                        }}
                        aria-label={`Remove ${slo.name}`}
                        className="h-7 w-7 p-0 text-sub hover:text-danger min-touch-coarse"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                  <div className="col-span-2 @container sm:col-span-1">
                    {/* The last one is wider: its dial stands beside the figure. */}
                    <div className="mt-3 grid grid-cols-2 gap-3 text-xs @lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.3fr)]">
                      <div>
                        <div className="text-sub">Target</div>
                        <div className="font-data text-lg leading-6 text-text">
                          {targetPercent(slo.target)}%
                        </div>
                        <div className="text-sub">{windowOf(slo)}-day window</div>
                      </div>
                      <div>
                        <div className="text-sub">Budget</div>
                        <div className="font-data text-lg leading-6 text-text">
                          {minutesWords(budget)} min
                        </div>
                        <div className="text-sub">{minutesWords(consumed)} consumed</div>
                      </div>
                      <div>
                        <div className="text-sub">Remaining</div>
                        <div className={`font-data text-lg leading-6 ${look.value}`}>
                          {remainingPct.toFixed(1)}%
                        </div>
                        <div className="text-sub">{status.label}</div>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-end gap-x-1 sm:gap-x-1.5">
                          <div>
                            <div className="whitespace-nowrap text-sub">Burn rate</div>
                            <div
                              className={`font-data text-lg leading-6 ${fast ? "text-warning" : "text-text"}`}
                            >
                              {rateText(recent.rate)}
                            </div>
                          </div>
                          <Gauge value={recent.rate} max={3} bands={RATE_BANDS} className="h-8" />
                        </div>
                        <div className="text-balance text-sub">
                          {recent.rate === null
                            ? "Needs a budget"
                            : `last ${recent.days === 1 ? "day" : `${recent.days} days`}${
                                average.days > recent.days
                                  ? `; ${rateText(average.rate)} over ${average.days}`
                                  : ""
                              }`}
                        </div>
                      </div>
                    </div>
                    {(row.outlook || row.trend || row.incident) && (
                      <p className="mt-3 text-xs text-text">
                        {[
                          row.outlook,
                          row.trend
                            ? `Error minutes a week are ${row.trend === "up" ? "rising" : "falling"}.`
                            : null,
                          row.incident,
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      </p>
                    )}
                    {/* What is used, for a quick look: a flag where At risk starts, a spill once it is over. */}
                    {noBudget ? (
                      <div
                        className="mt-3 h-2.5 rounded-full border border-dashed border-border"
                        aria-hidden="true"
                      />
                    ) : (
                      <Meter
                        value={over ? 101 : burned ? 100 : (consumed / budget) * 100}
                        fill={look.bar}
                        flag={AT_RISK_USED}
                        flagColor="var(--warning)"
                        small
                        className={over ? "mb-2 mt-2" : "mt-2"}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {sloRows.length > 0 && (
        <p className="mt-3 text-xs text-sub">
          Burn rate is how fast the budget is going: at 1× it would all be used in one window, at 2×
          in half of one. A day with nothing logged counts as a day without errors. It is read by
          day, so it doesn&apos;t replace hourly alerts on the service itself.
        </p>
      )}

      {history.length > 1 && (
        <ChartCard
          title="Error budget used"
          height={320}
          className="mt-6"
          summary={chartText.summary}
          table={chartText.table}
        >
          <BudgetUsedChart data={history} series={chartedSlos} />
        </ChartCard>
      )}

      {burnLog.length > 0 && (
        <SectionCard title="Burn log" icon={AlertTriangle} titleSize="lg" className="mt-6">
          <ul className="divide-y divide-border">
            {burnRows.map(({ burn, sloName }) => (
              <li key={burn.id} className="flex items-center gap-3 py-2 text-sm">
                {/* A phone keeps the width for the name; the date is written under it. */}
                <CalendarLeaf date={burn.date} small className="hidden sm:inline-block" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-text">{sloName}</span>
                  <span className="block text-xs text-sub">{formatDate(burn.date)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="whitespace-nowrap font-data text-text">
                    {minutesText(burn.errorMinutes)}
                  </span>
                  {/* All one length, whatever the words over it. */}
                  <Meter
                    value={burn.errorMinutes}
                    max={longestBurn}
                    small
                    className="w-20 sm:w-32"
                  />
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  data-remove-row
                  onClick={(e) =>
                    removeFocusedRow(
                      e.currentTarget,
                      () => removeBurn(burn, sloName),
                      () => document.getElementById("burn-minutes")
                    )
                  }
                  aria-label={`Delete ${minutesText(burn.errorMinutes)} on ${formatDate(burn.date)} from ${sloName}`}
                  className="h-9 w-9 shrink-0 p-0 text-sub hover:text-danger"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {burnLog.length > BURN_LOG_ROWS && (
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              aria-expanded={allBurns}
              onClick={() => setAllBurns((v) => !v)}
            >
              {allBurns ? `Show the latest ${BURN_LOG_ROWS}` : `Show all ${burnLog.length}`}
            </Button>
          )}
        </SectionCard>
      )}
    </ToolPageWrapper>
  );
}

/** The pencil a closed edit form hands the focus back to. */
const editButtonId = (sloId: string) => `slo-edit-${sloId}`;

/** An SLO's settings edited in place of its card: the boxes and checks of "Define an SLO". */
function SloEditor({
  slo,
  onSave,
  onCancel,
}: {
  slo: SloDefinition;
  onSave: (settings: SloSettings) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<SloDraft, SloSettings, SloField>({
    initial: () => sloDraftFrom(slo),
    validate: (d) => {
      const errors = sloFieldErrors(d);
      return hasErrors(errors) ? { ok: false, errors } : { ok: true, values: sloSettings(d) };
    },
    onSave,
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  useEffect(() => {
    formRef.current?.querySelector("input")?.focus();
  }, [formRef]);
  const budget = draftBudgetWords(draft);
  return (
    <div
      role="group"
      aria-label={`Edit ${slo.name}`}
      className="rounded-lg border border-accent/40 bg-card p-3"
    >
      <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
        <Field label="Name" error={errors.name} required>
          {(props) => (
            <Input
              {...props}
              value={draft.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label="SLI description" error={errors.sliDescription} required>
          {(props) => (
            <Input
              {...props}
              value={draft.sliDescription}
              onChange={(e) => update({ sliDescription: e.target.value })}
            />
          )}
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Target (%)" error={errors.targetPct} required>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                value={draft.targetPct}
                onChange={(e) => update({ targetPct: e.target.value })}
                className="font-data"
              />
            )}
          </Field>
          <Field label="Window (days)" error={errors.windowDays} required>
            {(props) => (
              <Input
                {...props}
                inputMode="numeric"
                value={draft.windowDays}
                onChange={(e) => update({ windowDays: e.target.value })}
                className="font-data"
              />
            )}
          </Field>
        </div>
        <p aria-live="polite" className={`text-xs ${budget.none ? "text-warning" : "text-sub"}`}>
          {budget.text}
        </p>
        <Field label="Description (optional)">
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={draft.description}
              onChange={(e) => update({ description: e.target.value })}
              className="resize-none"
            />
          )}
        </Field>
        <p className="text-xs text-sub">
          The logged error minutes stay. The budget, burn rate and chart follow the new target and
          window.
        </p>
      </ItemForm>
    </div>
  );
}

/** Why the form above can't be submitted yet; renders nothing when valid. */
function FormErrors({ id, errors }: { id: string; errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <div id={id} role="alert" className="text-xs text-danger space-y-0.5">
      {errors.map((e) => (
        <p key={e}>{e}</p>
      ))}
    </div>
  );
}

/**
 * String-draft numeric field (commit on blur / Enter). Keeps the cursor
 * stable while users type — no mid-edit clamp. `onTyping` hears each
 * keystroke's text before it commits, for a readout that must match the
 * field as it is typed.
 */
function NumericField({
  id,
  label,
  value,
  onChange,
  onTyping,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onTyping?: (v: string) => void;
  placeholder?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  // R-DRAFT: track the last value we synced from props. A parent re-render
  // that ships the same `value` would otherwise clobber the user's in-flight
  // typing — both because of the effect and because focused inputs should
  // never be reset under the cursor.
  const lastCommittedRef = useRef(value);
  useEffect(() => {
    if (document.activeElement === inputRef.current) return;
    if (value === lastCommittedRef.current) return;
    setDraft(value);
    lastCommittedRef.current = value;
  }, [value]);
  return (
    <div>
      <Label htmlFor={id} className="text-xs text-sub">
        {label}
      </Label>
      <Input
        id={id}
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          onTyping?.(e.target.value);
        }}
        onBlur={() => {
          lastCommittedRef.current = draft;
          onChange(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            lastCommittedRef.current = draft;
            onChange(draft);
            (e.target as HTMLInputElement).blur();
          }
        }}
        placeholder={placeholder}
        className="bg-surface border-border font-data"
      />
    </div>
  );
}
