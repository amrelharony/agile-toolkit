"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { CircuitBoard, Plus, Trash2 } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Polarity, PolarityPole, Workspace } from "@/lib/stores/workspace-types";
import { generatePolarityPrompts } from "@/lib/ai-prompts/polarity-map";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { POLARITY_ACTIONS } from "@/lib/history/event-actions";
import { focusSoon } from "@/lib/utils/focus-soon";
import { focusFirstInvalid } from "@/lib/utils/form";
import { onEnter } from "@/lib/utils/on-enter";
import { cn } from "@/lib/utils";
import {
  missingPoleSides,
  missingPolarityFields,
  newPolarityWithPoles,
  newPole,
  samePoleLabels,
  type PoleSide,
} from "@/lib/polarity/model";
import { BlankMap, GROUND, OverBoth, PolarityLoop, PoleSign } from "./polarity-art";

/**
 * Per-pole textarea that holds a local draft of newline-separated bullet
 * lines, only committing on blur. The previous behavior called `upsertPole`
 * (and split-filter mid-edit) on every keystroke — that wrote the whole
 * workspace store on each character AND silently consumed empty interior
 * lines as the user typed (because `.filter(Boolean)` runs on every change).
 */
function PoleListTextarea({
  initial,
  rows = 3,
  placeholder,
  onCommit,
  id,
}: {
  initial: string[];
  rows?: number;
  placeholder?: string;
  onCommit: (lines: string[]) => void;
  id?: string;
}) {
  const joined = initial.join("\n");
  const [draft, setDraft] = useTypedDraft(joined);
  const commit = () => {
    // Passing through a list stored with a blank line or a space tidies nothing.
    if (draft === joined) return;
    const lines = draft
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    // Only a blank line was added: nothing to save, and the box shows what is stored.
    if (lines.join("\n") === joined) setDraft(joined);
    else onCommit(lines);
  };
  return (
    <Textarea
      id={id}
      rows={rows}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      placeholder={placeholder}
    />
  );
}

/** One of the map's four panes: a pole's good side over the line, or its bad one under it. */
function PolePane({
  good,
  side,
  id,
  label,
  children,
}: {
  good: boolean;
  side: PoleSide;
  /** The list's own id, for its label. */
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "min-w-0 p-3",
        "@xl:relative",
        good ? "@xl:row-start-1" : "@xl:row-start-3",
        side === "left"
          ? "@xl:col-start-1 @xl:border-r-[1.75px] @xl:border-text"
          : "@xl:col-start-2"
      )}
      style={{ backgroundColor: good ? GROUND.good : GROUND.bad }}
    >
      <label
        htmlFor={id}
        className={cn(
          "mb-1.5 flex items-center gap-1.5 text-xs font-medium",
          good ? "text-success" : "text-danger"
        )}
      >
        <PoleSign good={good} className="h-5 w-5" />
        {label}
      </label>
      {children}
    </div>
  );
}

/** A polarity's title in full: the card cuts a plain one after two lines. */
function PolarityTitle({ children }: { children: string }) {
  return <span className="block [overflow-wrap:anywhere]">{children}</span>;
}

/** The labels a pole-less polarity still needs before the map can be drawn. */
function NamePolesForm({
  title,
  sides,
  onSave,
}: {
  title: string;
  sides: PoleSide[];
  onSave: (labels: Partial<Record<PoleSide, string>>) => void;
}) {
  const [labels, setLabels] = useState<Partial<Record<PoleSide, string>>>({});
  // Failed attempts: each puts focus in the first label still empty.
  const [attempt, setAttempt] = useState(0);
  const attempted = attempt > 0;
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(formRef.current);
  }, [attempt]);
  const blank = sides.filter((side) => !labels[side]?.trim());
  const save = () => (blank.length > 0 ? setAttempt((n) => n + 1) : onSave(labels));
  const uid = useId();
  const errorId = `${uid}-poles-error`;
  return (
    <div ref={formRef}>
      <p className="text-sm text-sub">
        This polarity has no {sides.length === 2 ? "poles" : `${sides[0]} pole`} yet. Name{" "}
        {sides.length === 2 ? "them" : "it"} to map its upsides and downsides.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
        {sides.map((side) => (
          <Input
            key={side}
            placeholder={side === "left" ? "Left pole label" : "Right pole label"}
            aria-label={`${side === "left" ? "Left" : "Right"} pole label for ${title}`}
            value={labels[side] ?? ""}
            onKeyDown={onEnter(save)}
            onChange={(e) => setLabels((l) => ({ ...l, [side]: e.target.value }))}
            {...(attempted && blank.includes(side)
              ? { "aria-invalid": true as const, "aria-describedby": errorId }
              : {})}
          />
        ))}
      </div>
      {attempted && blank.length > 0 && (
        <p id={errorId} role="alert" className="mt-2 text-xs text-danger">
          Enter {blank.map((side) => `a ${side} pole label`).join(" and ")} to map this polarity.
        </p>
      )}
      <Button onClick={save} className="mt-3">
        Add poles
      </Button>
    </div>
  );
}

export function PolarityMapClient() {
  const polarities = useWorkspaceStore((s) => s.polarities ?? []);
  const poles = useWorkspaceStore((s) => s.polarityPoles ?? []);
  const upsertPol = useWorkspaceStore((s) => s.upsertPolarity);
  const removePol = useWorkspaceStore((s) => s.removePolarity);
  const upsertPole = useWorkspaceStore((s) => s.upsertPolarityPole);
  const { log } = useHistoryLogger("polarity-map");
  const exportRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  const [title, setTitle] = useState("");
  const [leftLabel, setLeftLabel] = useState("");
  const [rightLabel, setRightLabel] = useState("");
  const [greater, setGreater] = useState("");
  const [deeper, setDeeper] = useState("");

  // Create polarity used to do nothing, silently, when the title or a pole
  // label was empty. After a failed attempt the empty fields are flagged and
  // a message names them; it updates as they're filled in, and the first
  // one has focus.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(exportRef.current);
  }, [attempt]);
  // Same rule, and same rows, as the agent's create_polarity (lib/polarity/model).
  const missing = missingPolarityFields({ title, leftPole: leftLabel, rightPole: rightLabel });
  const showError = attempt > 0 && missing.length > 0;
  const errorId = `${uid}-create-error`;
  const flag = (empty: boolean) =>
    showError && empty ? { "aria-invalid": true as const, "aria-describedby": errorId } : {};

  function add() {
    if (missing.length > 0) {
      setAttempt((n) => n + 1);
      return;
    }
    const { polarity: pol, poles: newPoles } = newPolarityWithPoles(
      {
        title,
        leftPole: leftLabel,
        rightPole: rightLabel,
        greaterPurpose: greater,
        deeperFear: deeper,
      },
      () => crypto.randomUUID()
    );
    upsertPol(pol);
    for (const pole of newPoles) upsertPole(pole);
    log(POLARITY_ACTIONS.POLARITY_ADDED, { title: pol.title });
    // BUG-T6-polarity-map-1: do NOT emitSignal here — signal-bridge.ts
    // watches the workspace store and fires `decision.polarityMapped`
    // on `onAdded` for the polarities collection. Direct emit + bridge
    // emit = double-fire to every subscriber (downstream invalidation
    // double-busts cache keys `polarity:` and `decision:`).
    setTitle("");
    setLeftLabel("");
    setRightLabel("");
    setGreater("");
    setDeeper("");
    setAttempt(0);
  }

  // A polarity stored without its poles (an agent's, before create_polarity
  // wrote them) is shown with a form for the missing labels, not hidden.
  function namePoles(polarityId: string, labels: Partial<Record<PoleSide, string>>) {
    for (const side of missingPoleSides(polarityId, poles)) {
      upsertPole(newPole(polarityId, side, labels[side] ?? "", () => crypto.randomUUID()));
    }
    // The form gives way to the map: on to the left pole's upsides.
    focusSoon(() => {
      const left = (useWorkspaceStore.getState().polarityPoles ?? []).find(
        (p) => p.polarityId === polarityId && p.side === "left"
      );
      return left && document.getElementById(`${uid}-${left.id}-up`);
    });
  }

  function updatePoleLines(p: PolarityPole, kind: "upsides" | "downsides", lines: string[]) {
    upsertPole({ ...p, [kind]: lines });
    log(POLARITY_ACTIONS.POLE_UPDATED, { id: p.id, kind });
  }

  const removeButtonId = (id: string) => `${uid}-${id}-remove`;

  function remove(pol: Polarity) {
    const at = polarities.findIndex((x) => x.id === pol.id);
    const beside = polarities[at + 1] ?? polarities[at - 1];
    removeRowWithUndo({
      name: pol.title,
      lists: ["polarities", "polarityPoles"],
      remove: () => {
        removePol(pol.id);
        log(POLARITY_ACTIONS.POLARITY_REMOVED, { id: pol.id });
      },
    });
    focusSoon(() =>
      beside
        ? document.getElementById(removeButtonId(beside.id))
        : exportRef.current?.querySelector("input")
    );
  }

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
        polarities: s.polarities,
        polarityPoles: s.polarityPoles,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Polarity Map",
      prompts: generatePolarityPrompts({ polarities, poles }, workspace),
    }),
    [polarities, poles, workspace]
  );

  const csvData = {
    headers: ["Polarity", "Pole", "Side", "Upsides", "Downsides", "Greater purpose", "Deeper fear"],
    rows: [
      ...poles.map((p) => {
        const pol = polarities.find((x) => x.id === p.polarityId);
        return [
          pol?.title ?? "",
          p.label,
          p.side,
          (p.upsides ?? []).join("; "),
          (p.downsides ?? []).join("; "),
          pol?.greaterPurpose ?? "",
          pol?.deeperFear ?? "",
        ];
      }),
      // One whose poles aren't named yet is on the page too.
      ...polarities
        .filter((pol) => !poles.some((p) => p.polarityId === pol.id))
        .map((pol) => [pol.title, "", "", "", "", pol.greaterPurpose ?? "", pol.deeperFear ?? ""]),
    ],
  };

  return (
    <ToolPageWrapper
      toolId="polarity-map"
      title="Polarity Map"
      description="Manage chronic tensions (e.g. centralisation vs autonomy) instead of solving them. Each polarity has two poles, each with upsides and downsides."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard title="New polarity" icon={Plus}>
          <div className="@container">
            <div className="flex flex-col gap-x-8 gap-y-5 @2xl:flex-row @2xl:items-center">
              <div className="min-w-0 flex-1">
                {/* Disabled until hydration: text typed earlier would be lost. */}
                <ReadyFieldset>
                  <Input
                    placeholder="Polarity title (e.g. Autonomy ↔ Standardisation)"
                    aria-label="Polarity title"
                    value={title}
                    onKeyDown={onEnter(add)}
                    onChange={(e) => setTitle(e.target.value)}
                    {...flag(!title.trim())}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                    <Input
                      placeholder="Left pole label"
                      aria-label="Left pole label"
                      value={leftLabel}
                      onKeyDown={onEnter(add)}
                      onChange={(e) => setLeftLabel(e.target.value)}
                      {...flag(!leftLabel.trim())}
                    />
                    <Input
                      placeholder="Right pole label"
                      aria-label="Right pole label"
                      value={rightLabel}
                      onKeyDown={onEnter(add)}
                      onChange={(e) => setRightLabel(e.target.value)}
                      {...flag(
                        !rightLabel.trim() ||
                          samePoleLabels({ leftPole: leftLabel, rightPole: rightLabel })
                      )}
                    />
                  </div>
                  <Input
                    placeholder="Greater purpose (above both poles)"
                    aria-label="Greater purpose (above both poles)"
                    value={greater}
                    onKeyDown={onEnter(add)}
                    onChange={(e) => setGreater(e.target.value)}
                    className="mt-2"
                  />
                  <Input
                    placeholder="Deeper fear (below both poles)"
                    aria-label="Deeper fear (below both poles)"
                    value={deeper}
                    onKeyDown={onEnter(add)}
                    onChange={(e) => setDeeper(e.target.value)}
                    className="mt-2"
                  />
                  {showError && (
                    <p id={errorId} role="alert" className="mt-2 text-xs text-danger">
                      Enter{" "}
                      {missing.length === 1
                        ? missing[0]
                        : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`}{" "}
                      to create the polarity.
                    </p>
                  )}
                  <Button onClick={add} className="mt-3 gap-1">
                    <Plus className="w-4 h-4" />
                    Create polarity
                  </Button>
                </ReadyFieldset>
              </div>
              {/* On a narrow page only until there is a map of their own to look at. */}
              <BlankMap
                left={leftLabel}
                right={rightLabel}
                className={cn(
                  "@2xl:block @2xl:w-80 @2xl:shrink-0 print:hidden",
                  polarities.length > 0 && "hidden"
                )}
              />
            </div>
          </div>
        </SectionCard>

        {polarities.map((pol) => {
          const left = poles.find((p) => p.polarityId === pol.id && p.side === "left");
          const right = poles.find((p) => p.polarityId === pol.id && p.side === "right");
          if (!left || !right) {
            return (
              <SectionCard
                key={pol.id}
                title={<PolarityTitle>{pol.title}</PolarityTitle>}
                icon={CircuitBoard}
                actions={
                  <button
                    id={removeButtonId(pol.id)}
                    type="button"
                    onClick={() => remove(pol)}
                    aria-label={`Remove polarity: ${pol.title}`}
                    className="min-touch-coarse inline-flex items-center justify-center text-sub hover:text-danger"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                }
              >
                <NamePolesForm
                  title={pol.title}
                  sides={missingPoleSides(pol.id, poles)}
                  onSave={(labels) => namePoles(pol.id, labels)}
                />
              </SectionCard>
            );
          }
          return (
            <SectionCard
              key={pol.id}
              title={<PolarityTitle>{pol.title}</PolarityTitle>}
              icon={CircuitBoard}
              actions={
                <button
                  id={removeButtonId(pol.id)}
                  type="button"
                  onClick={() => remove(pol)}
                  aria-label={`Remove polarity: ${pol.title}`}
                  className="min-touch-coarse inline-flex items-center justify-center text-sub hover:text-danger"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              }
            >
              <div className="@container space-y-2.5">
                {pol.greaterPurpose && <OverBoth kind="purpose">↑ {pol.greaterPurpose}</OverBoth>}
                {/* Where there is room, one map: a pole a column, good over bad, its name in the
                    loop between them. Narrower, a card a pole. Each goes by the map's own width. */}
                <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @xl:gap-0 @xl:overflow-hidden @xl:rounded-md @xl:border-[1.75px] @xl:border-text @xl:bg-card">
                  <PolarityLoop className="relative hidden @xl:col-span-2 @xl:col-start-1 @xl:row-start-2 @xl:block" />
                  {[left, right].map((p) => (
                    <div
                      key={p.id}
                      className="min-w-0 overflow-hidden rounded-md border-[1.75px] border-text bg-card @xl:contents"
                    >
                      <div
                        className={cn(
                          "relative flex min-w-0 items-center px-3 py-2 text-sm font-bold text-text @xl:row-start-2 @xl:min-h-32 @xl:justify-center @xl:py-10",
                          // Inside its half of the loop, which is closed on its outer side.
                          p.side === "left"
                            ? "@xl:col-start-1 @xl:pl-[31%] @xl:pr-[23%]"
                            : "@xl:col-start-2 @xl:pl-[23%] @xl:pr-[31%]"
                        )}
                      >
                        <span className="min-w-0 [overflow-wrap:anywhere] @xl:bg-card @xl:px-2 @xl:py-0.5 @xl:text-center">
                          {p.label}
                        </span>
                      </div>
                      <PolePane
                        good
                        side={p.side}
                        id={`${uid}-${p.id}-up`}
                        label="Upsides (one per line)"
                      >
                        <PoleListTextarea
                          key={`up-${p.id}`}
                          id={`${uid}-${p.id}-up`}
                          initial={p.upsides ?? []}
                          onCommit={(lines) => updatePoleLines(p, "upsides", lines)}
                          placeholder="What goes well at this pole?"
                        />
                      </PolePane>
                      <PolePane
                        good={false}
                        side={p.side}
                        id={`${uid}-${p.id}-dn`}
                        label="Downsides (one per line)"
                      >
                        <PoleListTextarea
                          key={`dn-${p.id}`}
                          id={`${uid}-${p.id}-dn`}
                          initial={p.downsides ?? []}
                          onCommit={(lines) => updatePoleLines(p, "downsides", lines)}
                          placeholder="What goes wrong when over-focused on this pole?"
                        />
                      </PolePane>
                    </div>
                  ))}
                </div>
                {pol.deeperFear && <OverBoth kind="fear">↓ {pol.deeperFear}</OverBoth>}
              </div>
            </SectionCard>
          );
        })}

        {polarities.length > 0 && (
          <div className="flex gap-2">
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename="polarity-map"
              csvData={csvData}
              jsonData={{ polarities, poles }}
              targetRef={exportRef}
            />
          </div>
        )}
      </div>
    </ToolPageWrapper>
  );
}
