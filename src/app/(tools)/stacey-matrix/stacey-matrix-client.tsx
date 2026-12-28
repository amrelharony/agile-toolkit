"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import dynamic from "next/dynamic";
import { Atom, Plus, Trash2 } from "lucide-react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { StaceyItem, Workspace } from "@/lib/stores/workspace-types";
import { generateStaceyPrompts } from "@/lib/ai-prompts/stacey-matrix";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { STACEY_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { themed } from "@/lib/utils/theme-color";
import { focusFirstInvalid, parseNumber } from "@/lib/utils/form";
import { onEnter } from "@/lib/utils/on-enter";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { isMetric, metricProblem } from "@/lib/metrics/validate";

// Recharts loads with the chart, not the page; the placeholder fills the
// chart's fixed-height box while it does.
const StaceyScatterChart = dynamic(
  part(() => import("./charts").then((m) => m.StaceyScatterChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

/**
 * Why a 0–1 axis as typed can't be plotted, or null when it can (0 and 1
 * included): blank asks for a value, anything else outside 0–1 gets the
 * shared rule's message (lib/metrics/validate). Never a clamp or a 0.5
 * stand-in: 7 on a 1–10 scale was stored as 1, a blank as 0.5, and the
 * item landed in a region nobody chose.
 */
function axisError(raw: string): string | null {
  const n = parseNumber(raw);
  if (n === undefined) return "Enter a number from 0 to 1.";
  return metricProblem("fraction", n);
}

function regionOf(agreement: number, certainty: number): StaceyItem["region"] {
  // BUG-T8-stacey-matrix-1: classic Stacey "complicated" is "ONE axis
  // high AND the other LOW". The prior `<= 0.66` band was too wide —
  // a mid+high point (e.g. agreement 0.5, certainty 0.7) bucketed as
  // complicated instead of complex. Tighten the low-side to `< 0.33`
  // so the band actually means "low" rather than "below the high
  // threshold".
  // 0..1 scales — 0.33 / 0.66 split bands.
  if (agreement >= 0.66 && certainty >= 0.66) return "simple";
  if (agreement <= 0.33 && certainty <= 0.33) return "chaotic";
  if ((agreement >= 0.66 && certainty < 0.33) || (certainty >= 0.66 && agreement < 0.33)) {
    return "complicated";
  }
  return "complex";
}
const COLORS: Record<NonNullable<StaceyItem["region"]>, string> = {
  simple: "#00ff88",
  complicated: "#00f0ff",
  complex: "#9d4edd",
  chaotic: "#ff6b6b",
};

export function StaceyMatrixClient() {
  const list = useWorkspaceStore((s) => s.staceyItems ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertStaceyItem);
  const removeOne = useWorkspaceStore((s) => s.removeStaceyItem);
  const { log } = useHistoryLogger("stacey-matrix");
  const exportRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [agreement, setAgreement] = useState("0.5");
  const [certainty, setCertainty] = useState("0.5");
  // Failed Plot attempts: from the first one, the name and each axis show why the
  // item can't be plotted, the messages follow the typing, and the first such
  // field has focus.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(exportRef.current);
  }, [attempt]);
  const errors =
    attempt > 0
      ? {
          title: title.trim() ? null : "Name the item or problem.",
          agreement: axisError(agreement),
          certainty: axisError(certainty),
        }
      : { title: null, agreement: null, certainty: null };
  const errorId = useId();

  function add() {
    // 0 is a value, the chaotic corner, never a blank (`parseFloat("0") ||
    // 0.5` once moved it to the centre). Nothing is plotted, logged or
    // signalled while the name or an axis is blank, or an axis is outside
    // 0–1, and what was typed stays to be fixed.
    const a = parseNumber(agreement);
    const c = parseNumber(certainty);
    if (!title.trim() || !isMetric("fraction", a) || !isMetric("fraction", c)) {
      setAttempt((n) => n + 1);
      return;
    }
    const item: StaceyItem = {
      id: crypto.randomUUID(),
      title: title.trim(),
      agreement: a,
      certainty: c,
      region: regionOf(a, c),
      loggedAt: new Date().toISOString(),
    };
    upsert(item);
    log(STACEY_ACTIONS.ITEM_ADDED, { title: item.title, region: item.region });
    emitSignal({
      kind: "decision.staceyClassified",
      at: item.loggedAt,
      toolId: "stacey-matrix",
      payload: item,
    });
    setTitle("");
    setAgreement("0.5");
    setCertainty("0.5");
    setAttempt(0);
  }

  const remove = (it: StaceyItem) =>
    removeRowWithUndo({
      name: it.title,
      lists: ["staceyItems"],
      remove: () => {
        removeOne(it.id);
        log(STACEY_ACTIONS.ITEM_REMOVED, { id: it.id });
      },
    });

  /** With a region's last item deleted: on another region's, else on the name box. */
  const besideRegion = () =>
    exportRef.current?.querySelector<HTMLElement>("[data-remove-row]") ?? titleRef.current;

  const scatter = list.map((it) => ({
    title: it.title,
    x: it.certainty,
    y: it.agreement,
    region: it.region,
  }));
  const grouped = useMemo(() => {
    const m: Record<string, StaceyItem[]> = {
      simple: [],
      complicated: [],
      complex: [],
      chaotic: [],
    };
    // R5: defend against out-of-schema region values (e.g. legacy
    // `"unknown"` from a pre-migration persist). The previous
    // `m[bad].push(it)` crashed on undefined. Bucket unknown values
    // into "complex" so the item still renders.
    for (const it of list) {
      const bucket = m[it.region ?? "complex"] ?? m.complex;
      bucket.push(it);
    }
    return m;
  }, [list]);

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
        staceyItems: s.staceyItems,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Stacey Matrix",
      prompts: generateStaceyPrompts({ items: list, grouped }, workspace),
    }),
    [list, grouped, workspace]
  );

  const csvData = {
    headers: ["Title", "Agreement", "Certainty", "Region"],
    rows: list.map((it) => [it.title, it.agreement, it.certainty, it.region ?? ""]),
  };

  return (
    <ToolPageWrapper
      toolId="stacey-matrix"
      title="Stacey Matrix"
      description="Plot work on Certainty (how) vs Agreement (what), 0–1. The plot region recommends a leadership approach."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard title="Plot item" icon={Plus}>
          {/* Disabled until hydration: values typed earlier would be lost. */}
          <ReadyFieldset>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Field label="Item or problem">
                {(props) => (
                  <Input
                    {...props}
                    ref={titleRef}
                    placeholder="Item / problem"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={onEnter(add)}
                    aria-invalid={errors.title ? true : undefined}
                    aria-describedby={errors.title ? `${errorId}-title` : undefined}
                  />
                )}
              </Field>
              {/* Labels on screen: with 0.5 filled in, the two boxes looked the same. */}
              <Field label="Agreement (0–1)">
                {(props) => (
                  <Input
                    {...props}
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={agreement}
                    onChange={(e) => setAgreement(e.target.value)}
                    onKeyDown={onEnter(add)}
                    aria-invalid={errors.agreement ? true : undefined}
                    aria-describedby={errors.agreement ? `${errorId}-agreement` : undefined}
                  />
                )}
              </Field>
              <Field label="Certainty (0–1)">
                {(props) => (
                  <Input
                    {...props}
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={certainty}
                    onChange={(e) => setCertainty(e.target.value)}
                    onKeyDown={onEnter(add)}
                    aria-invalid={errors.certainty ? true : undefined}
                    aria-describedby={errors.certainty ? `${errorId}-certainty` : undefined}
                  />
                )}
              </Field>
            </div>
            {errors.title && (
              <p id={`${errorId}-title`} className="mt-1 text-xs text-danger" role="alert">
                {errors.title}
              </p>
            )}
            {errors.agreement && (
              <p id={`${errorId}-agreement`} className="mt-1 text-xs text-danger" role="alert">
                Agreement: {errors.agreement}
              </p>
            )}
            {errors.certainty && (
              <p id={`${errorId}-certainty`} className="mt-1 text-xs text-danger" role="alert">
                Certainty: {errors.certainty}
              </p>
            )}
            <Button onClick={add} className="mt-3 gap-1">
              <Plus className="w-4 h-4" />
              Plot
            </Button>
          </ReadyFieldset>
        </SectionCard>

        {scatter.length > 0 && (
          <SectionCard
            title="Matrix"
            icon={Atom}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="stacey-matrix"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <div className="-mx-2 h-80">
              <StaceyScatterChart data={scatter} />
            </div>
          </SectionCard>
        )}

        {list.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(["simple", "complicated", "complex", "chaotic"] as const).map((r) => (
              <div key={r} className="border border-border rounded p-3 bg-surface-deep min-w-0">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold uppercase" style={{ color: themed(COLORS[r]) }}>
                    {r}
                  </span>
                  <span className="text-xs text-sub">{grouped[r].length}</span>
                </div>
                <ul className="space-y-1 text-sm">
                  {grouped[r].map((it) => (
                    <li key={it.id} className="flex items-center justify-between min-w-0">
                      <span className="min-w-0 flex-1 break-words text-text">{it.title}</span>
                      <span className="text-xs text-sub mx-2 font-mono shrink-0">
                        a{it.agreement.toFixed(2)} c{it.certainty.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        data-remove-row
                        onClick={(e) =>
                          removeFocusedRow(e.currentTarget, () => remove(it), besideRegion)
                        }
                        aria-label={`Remove ${it.title}`}
                        className="min-touch-coarse inline-flex items-center justify-center text-sub hover:text-danger"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </ToolPageWrapper>
  );
}
