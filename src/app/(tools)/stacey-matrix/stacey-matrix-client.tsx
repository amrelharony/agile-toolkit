"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Atom, Plus } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Ruler } from "@/components/ink/ruler";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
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
import { AGREED, APART, CLEAR_ROAD, INTO_FOG } from "@/lib/ink/drawings/options/stacey-matrix";
import type { InkDrawing } from "@/lib/ink/types";
import { emitSignal } from "@/lib/signals/signal-bus";
import { focusFirstInvalid, parseNumber } from "@/lib/utils/form";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { isMetric, metricProblem } from "@/lib/metrics/validate";
import { RegionList } from "./region-list";
import { REGIONS, listedIn, regionOf, type Region } from "./regions";
import { onEnter } from "@/lib/utils/on-enter";
import { StaceyMap } from "./stacey-map";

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

/** What 0 and 1 stand for on a scale, with the number typed for it in its place between them. */
function ScaleEnds({ none, full, value }: { none: InkDrawing; full: InkDrawing; value?: number }) {
  return (
    <div className="mt-1.5 flex items-end gap-1 pr-4" aria-hidden="true">
      <InkArt drawing={none} still className="h-9 w-9" />
      <Ruler
        max={1}
        ticks={3}
        marks={value === undefined ? [] : [{ kind: "now", at: value }]}
        className="min-w-0 flex-1"
      />
      <InkArt drawing={full} still className="h-9 w-9" />
    </div>
  );
}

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

  /** An axis as typed, when it can be plotted: the map shows where it would land. */
  const typed = (raw: string) => {
    const n = parseNumber(raw);
    return isMetric("fraction", n) ? n : undefined;
  };
  const grouped = useMemo(() => {
    const m: Record<Region, StaceyItem[]> = {
      simple: [],
      complicated: [],
      complex: [],
      chaotic: [],
    };
    // R5: defend against out-of-schema region values (e.g. legacy
    // `"unknown"` from a pre-migration persist). The previous
    // `m[bad].push(it)` crashed on undefined. Bucket unknown values
    // into "complex" so the item still renders (listedIn).
    for (const it of list) m[listedIn(it)].push(it);
    return m;
  }, [list]);
  /** Each item's number, on its pin and in its list. */
  const numberOf = useMemo(() => new Map(list.map((it, i) => [it.id, i + 1])), [list]);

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
            <div className="@container">
              <div className="grid grid-cols-1 gap-x-3 gap-y-2 @[24rem]:grid-cols-2 @[40rem]:grid-cols-3">
                <Field label="Item or problem" className="@[24rem]:col-span-2 @[40rem]:col-span-1">
                  {(props) => (
                    <Input
                      {...props}
                      ref={titleRef}
                      placeholder="Item / problem"
                      value={title}
                      onKeyDown={onEnter(add)}
                      onChange={(e) => setTitle(e.target.value)}
                      aria-invalid={errors.title ? true : undefined}
                      aria-describedby={errors.title ? `${errorId}-title` : undefined}
                    />
                  )}
                </Field>
                {/* Labels on screen: with 0.5 filled in, the two boxes looked the same. */}
                <div className="min-w-0">
                  <Field label="Agreement (0–1)">
                    {(props) => (
                      <Input
                        {...props}
                        type="number"
                        step="0.05"
                        min="0"
                        max="1"
                        value={agreement}
                        onKeyDown={onEnter(add)}
                        onChange={(e) => setAgreement(e.target.value)}
                        aria-invalid={errors.agreement ? true : undefined}
                        aria-describedby={errors.agreement ? `${errorId}-agreement` : undefined}
                      />
                    )}
                  </Field>
                  <ScaleEnds none={APART} full={AGREED} value={typed(agreement)} />
                </div>
                <div className="min-w-0">
                  <Field label="Certainty (0–1)">
                    {(props) => (
                      <Input
                        {...props}
                        type="number"
                        step="0.05"
                        min="0"
                        max="1"
                        value={certainty}
                        onKeyDown={onEnter(add)}
                        onChange={(e) => setCertainty(e.target.value)}
                        aria-invalid={errors.certainty ? true : undefined}
                        aria-describedby={errors.certainty ? `${errorId}-certainty` : undefined}
                      />
                    )}
                  </Field>
                  <ScaleEnds none={INTO_FOG} full={CLEAR_ROAD} value={typed(certainty)} />
                </div>
              </div>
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

        {/* Drawn before the first item too, but silent: with nothing on it, it has nothing to say. */}
        <div aria-hidden={list.length === 0 ? true : undefined}>
          <SectionCard
            title="Matrix"
            icon={Atom}
            actions={
              list.length > 0 && (
                <>
                  <AiPromptGenerator config={promptConfig} />
                  <ExportButton
                    filename="stacey-matrix"
                    csvData={csvData}
                    jsonData={list}
                    targetRef={exportRef}
                  />
                </>
              )
            }
          >
            <div className="@container">
              <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 @2xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] @3xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
                <StaceyMap items={list} agreement={typed(agreement)} certainty={typed(certainty)} />
                <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 @lg:grid-cols-2 @2xl:grid-cols-[minmax(0,1fr)]">
                  {REGIONS.map((r) => (
                    <RegionList
                      key={r}
                      region={r}
                      items={grouped[r]}
                      numberOf={numberOf}
                      onRemove={(it, button) =>
                        removeFocusedRow(button, () => remove(it), besideRegion)
                      }
                    />
                  ))}
                </div>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
    </ToolPageWrapper>
  );
}
