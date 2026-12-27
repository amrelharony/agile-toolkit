"use client";

import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { IdCard, Plus, Trash2 } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelCard, WhiteboardObject, Workspace } from "@/lib/stores/workspace-types";
import { generateModelCardPrompts } from "@/lib/ai-prompts/model-card";
import { modelCardShortIds } from "@/lib/model-cards/short-ids";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { MODEL_CARD_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { undoable } from "@/lib/utils/undoable";

/** A canvas card's link to a model card, as the delete found it. */
type CanvasLink = { id: string; sourceRef: NonNullable<WhiteboardObject["sourceRef"]> };

/** The canvas cards pinned to model card `id` (the store's remove unpins them). */
function canvasLinksTo(id: string): CanvasLink[] {
  return (useWorkspaceStore.getState().whiteboardObjects ?? []).flatMap((o) =>
    o.sourceRef && o.sourceRef.tool === "modelCard" && o.sourceRef.entityId === id
      ? [{ id: o.id, sourceRef: o.sourceRef }]
      : []
  );
}

/**
 * Re-pin cards a delete unpinned (its Undo), each only while it is still
 * there and unpinned, as lib/risks/store's restoreRiskRecord does.
 */
function repinCanvasCards(links: readonly CanvasLink[]): void {
  if (links.length === 0) return;
  const objects = new Map(
    (useWorkspaceStore.getState().whiteboardObjects ?? []).map((o) => [o.id, o])
  );
  const at = new Date().toISOString();
  const back = links.flatMap(({ id, sourceRef }) => {
    const o = objects.get(id);
    // version + updatedAt bump so peers accept the change (last write wins).
    return o && !o.sourceRef ? [{ ...o, sourceRef, version: o.version + 1, updatedAt: at }] : [];
  });
  if (back.length > 0) useWorkspaceStore.getState().upsertWhiteboardObjects(back);
}

/**
 * What a card is called in its Remove and its Undo: its model name and its
 * id, "Atlas-B, ID be9672b7". There is no edit, so a model's next revision
 * is another card under the same name, and the name alone gave every
 * revision the same Remove and the same Undo.
 */
function cardName(c: ModelCard, ids: ReadonlyMap<string, string>): string {
  return `${c.modelName}, ID ${ids.get(c.id) ?? c.id}`;
}

/**
 * When a card was last saved, in the reader's time zone, to the minute.
 * A date that does not parse is shown as stored; none, nothing.
 */
function updatedLabel(iso: string | undefined): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ModelCardClient() {
  const list = useWorkspaceStore((s) => s.modelCards ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertModelCard);
  const removeOne = useWorkspaceStore((s) => s.removeModelCard);
  const { log } = useHistoryLogger("model-card");
  const exportRef = useRef<HTMLDivElement>(null);

  const [draft, setDraft] = useState<Omit<ModelCard, "id" | "updatedAt">>({
    modelName: "",
    intendedUse: "",
    trainingData: "",
    evaluation: "",
    limitations: "",
    license: "",
  });

  const needs = useRequiredBoxes(
    exportRef,
    { modelName: draft.modelName },
    { modelName: "Enter the model's name." }
  );

  function save() {
    if (!needs.filled()) return;
    const item: ModelCard = {
      id: crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
      ...draft,
    };
    upsert(item);
    log(MODEL_CARD_ACTIONS.CARD_SAVED, { modelName: item.modelName });
    emitSignal({
      kind: "modelCard.published",
      at: item.updatedAt,
      toolId: "model-card",
      payload: item,
    });
    setDraft({
      modelName: "",
      intendedUse: "",
      trainingData: "",
      evaluation: "",
      limitations: "",
      license: "",
    });
  }

  // Deleted at once, with Undo: the card goes back exactly as it was, at its
  // old place in the list, and the canvas cards the store's remove unpinned
  // from it are pinned again.
  function remove(id: string) {
    const ws = useWorkspaceStore.getState();
    const index = (ws.modelCards ?? []).findIndex((c) => c.id === id);
    if (index < 0) return;
    const card = (ws.modelCards ?? [])[index];
    const pinned = canvasLinksTo(id);
    undoable({
      label: `Deleted “${cardName(card, modelCardShortIds(ws.modelCards ?? []))}”`,
      apply: () => removeOne(id),
      revert: () => {
        const cards = useWorkspaceStore.getState().modelCards ?? [];
        if (!cards.some((c) => c.id === id)) {
          const next = [...cards];
          next.splice(Math.min(index, next.length), 0, card);
          useWorkspaceStore.setState({ modelCards: next });
        }
        repinCanvasCards(pinned);
      },
    });
    log(MODEL_CARD_ACTIONS.CARD_REMOVED, { id });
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
        modelCards: s.modelCards,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Model Card Builder",
      prompts: generateModelCardPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  // The same IDs the completeness prompt heads the cards with.
  const ids = useMemo(() => modelCardShortIds(list), [list]);

  // ID last, as in Decision Log's CSV, so the earlier columns keep their
  // places: the whole id, the stable reference the JSON carries too, and
  // whose end each card shows.
  const csvData = {
    headers: [
      "Model",
      "Intended use",
      "Training data",
      "Evaluation",
      "Limitations",
      "License",
      "Updated",
      "ID",
    ],
    rows: list.map((c) => [
      c.modelName,
      c.intendedUse ?? "",
      c.trainingData ?? "",
      c.evaluation ?? "",
      c.limitations ?? "",
      c.license ?? "",
      c.updatedAt,
      c.id,
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="model-card"
      title="Model Card Builder"
      description="Templated documentation for each model: intended use, training data, evaluation, biases & limitations, license."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard title="New model card" icon={Plus}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <Field label="Model name" hideLabel error={needs.missing.modelName}>
              {(field) => (
                <Input
                  {...field}
                  aria-required
                  placeholder="Model name"
                  value={draft.modelName}
                  onChange={(e) => setDraft({ ...draft, modelName: e.target.value })}
                />
              )}
            </Field>
            <Textarea
              placeholder="Intended use"
              aria-label="Intended use"
              value={draft.intendedUse}
              onChange={(e) => setDraft({ ...draft, intendedUse: e.target.value })}
              className="mt-2"
              rows={2}
            />
            <Textarea
              placeholder="Training data"
              aria-label="Training data"
              value={draft.trainingData}
              onChange={(e) => setDraft({ ...draft, trainingData: e.target.value })}
              className="mt-2"
              rows={2}
            />
            <Textarea
              placeholder="Evaluation results"
              aria-label="Evaluation results"
              value={draft.evaluation}
              onChange={(e) => setDraft({ ...draft, evaluation: e.target.value })}
              className="mt-2"
              rows={2}
            />
            <Textarea
              placeholder="Limitations & biases"
              aria-label="Limitations & biases"
              value={draft.limitations}
              onChange={(e) => setDraft({ ...draft, limitations: e.target.value })}
              className="mt-2"
              rows={2}
            />
            <Input
              placeholder="License"
              aria-label="License"
              value={draft.license}
              onChange={(e) => setDraft({ ...draft, license: e.target.value })}
              className="mt-2"
            />
            <Button onClick={save} className="mt-3 gap-1">
              <Plus className="w-4 h-4" />
              Save card
            </Button>
          </ReadyFieldset>
        </SectionCard>

        {list.length > 0 && (
          <SectionCard
            title={`Cards (${list.length})`}
            icon={IdCard}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="model-cards"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <ul className="space-y-3">
              {list.map((c) => {
                const updated = updatedLabel(c.updatedAt);
                return (
                  <li key={c.id} className="border border-border bg-surface-deep rounded p-3">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="min-w-0 font-mono text-sm text-text">{c.modelName}</span>
                      <button
                        data-remove-row
                        onClick={(e) =>
                          removeFocusedRow(
                            e.currentTarget,
                            () => remove(c.id),
                            () => exportRef.current?.querySelector<HTMLElement>("input")
                          )
                        }
                        aria-label={`Remove model card ${cardName(c, ids)}`}
                        className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-sub mb-2">
                      {updated && (
                        <>
                          Updated <time dateTime={c.updatedAt}>{updated}</time>
                          {" · "}
                        </>
                      )}
                      ID <span className="font-mono">{ids.get(c.id)}</span>
                    </p>
                    {c.intendedUse && (
                      <p className="text-xs text-sub mb-1">
                        <span className="text-text">Use:</span> {c.intendedUse}
                      </p>
                    )}
                    {c.trainingData && (
                      <p className="text-xs text-sub mb-1">
                        <span className="text-text">Training data:</span> {c.trainingData}
                      </p>
                    )}
                    {c.evaluation && (
                      <p className="text-xs text-sub mb-1">
                        <span className="text-text">Eval:</span> {c.evaluation}
                      </p>
                    )}
                    {c.limitations && (
                      <p className="text-xs text-sub mb-1">
                        <span className="text-text">Limits:</span> {c.limitations}
                      </p>
                    )}
                    {c.license && (
                      <p className="text-xs text-sub">
                        <span className="text-text">License:</span> {c.license}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
