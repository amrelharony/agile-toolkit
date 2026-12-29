"use client";

import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Database, Plus, Trash2 } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { unreadableNote } from "@/components/shared/item-form";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { PersonBadge } from "@/components/ink/person-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { VectorCollection, Workspace } from "@/lib/stores/workspace-types";
import { generateVectorInventoryPrompts } from "@/lib/ai-prompts/vector-store-inventory";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { VECTOR_INVENTORY_ACTIONS } from "@/lib/history/event-actions";
import { focusInView, unreadableInputs } from "@/lib/utils/form";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { toast } from "@/lib/utils/toast";
import { parseVectorDim } from "@/lib/vector-store/dim";
import { CardDrawer } from "./card-drawer";

export function VectorStoreInventoryClient() {
  const list = useWorkspaceStore((s) => s.vectorCollections ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertVectorCollection);
  const removeOne = useWorkspaceStore((s) => s.removeVectorCollection);
  const { log } = useHistoryLogger("vector-store-inventory");
  const exportRef = useRef<HTMLDivElement>(null);

  const formRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState("");
  const [model, setModel] = useState("");
  const [dim, setDim] = useState("");
  const [docs, setDocs] = useState("");
  const [refresh, setRefresh] = useState("");
  const [owner, setOwner] = useState("");

  function add() {
    if (!name.trim() || !model.trim()) {
      toast.error("Name and embedding model are required.");
      return;
    }
    // "5-" in Doc count reads as an empty box, and was saved as 0 documents.
    const [unread] = unreadableInputs(formRef.current);
    if (unread) {
      toast.error(unreadableNote(unread));
      focusInView(unread);
      return;
    }
    // BUG-RD3-vector-store-inventory-1: surface bad input instead of
    // silently clamping. The prior `parseNonNeg` mapped "abc" / blank
    // / negative inputs to 0; the user only noticed when the table
    // reported "0 docs" / "0 dim" later. Now: reject non-numeric and
    // negative values up-front with a toast; a blank doc count is still
    // allowed (defaults to 0). The dimension follows the agent's rule
    // (lib/vector-store/dim): a whole number above 0, never blank or 0.
    const parseNonNeg = (raw: string, label: string): number | null => {
      const trimmed = raw.trim();
      if (trimmed === "") return 0;
      const n = parseInt(trimmed, 10);
      if (!Number.isFinite(n) || n < 0 || String(n) !== trimmed) {
        toast.error(`${label} must be a non-negative integer (got "${raw}").`);
        return null;
      }
      return n;
    };
    const parsedDim = parseVectorDim(dim);
    if (!parsedDim.ok) {
      toast.error(parsedDim.error);
      return;
    }
    const parsedDocs = parseNonNeg(docs, "Document count");
    if (parsedDocs === null) return;
    const item: VectorCollection = {
      id: crypto.randomUUID(),
      name: name.trim(),
      embeddingModel: model.trim(),
      dim: parsedDim.dim,
      docCount: parsedDocs,
      refreshCadence: refresh.trim() || undefined,
      owner: owner.trim() || undefined,
    };
    upsert(item);
    log(VECTOR_INVENTORY_ACTIONS.COLLECTION_ADDED, { name: item.name });
    setName("");
    setModel("");
    setDim("");
    setDocs("");
    setRefresh("");
    setOwner("");
  }

  function remove({ id, name }: VectorCollection) {
    removeRowWithUndo({
      name,
      lists: ["vectorCollections"],
      remove: () => removeOne(id),
    });
    log(VECTOR_INVENTORY_ACTIONS.COLLECTION_REMOVED, { id });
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
        vectorCollections: s.vectorCollections,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Vector Store Inventory",
      prompts: generateVectorInventoryPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  const docsOf = (c: VectorCollection) => (Number.isFinite(c.docCount) ? c.docCount : 0);
  const mostDocs = Math.max(0, ...list.map(docsOf));

  const csvData = {
    headers: ["Name", "Embedding model", "Dim", "Docs", "Refresh", "Owner"],
    rows: list.map((c) => [
      c.name,
      c.embeddingModel,
      c.dim,
      c.docCount,
      c.refreshCadence ?? "",
      c.owner ?? "",
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="vector-store-inventory"
      title="Vector Store Inventory"
      description="Catalog of embedding collections with model, dimension, document count, refresh cadence, and ownership."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard title="Add collection" icon={Plus}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div
              ref={formRef}
              className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2"
            >
              <Input
                placeholder="Collection name"
                aria-label="Collection name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                placeholder="Embedding model"
                aria-label="Embedding model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
              <Input
                type="number"
                placeholder="Dimension"
                aria-label="Dimension"
                value={dim}
                onChange={(e) => setDim(e.target.value)}
              />
              <Input
                type="number"
                placeholder="Doc count"
                aria-label="Doc count"
                value={docs}
                onChange={(e) => setDocs(e.target.value)}
              />
              <Input
                placeholder="Refresh cadence"
                aria-label="Refresh cadence"
                value={refresh}
                onChange={(e) => setRefresh(e.target.value)}
              />
              <Input
                placeholder="Owner"
                aria-label="Owner"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
              />
            </div>
            <Button onClick={add} aria-label="Add collection" className="mt-3 gap-1">
              <Plus className="w-4 h-4" />
              Add
            </Button>
          </ReadyFieldset>
        </SectionCard>

        {list.length > 0 && (
          <SectionCard
            title={`Collections (${list.length})`}
            icon={Database}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="vector-inventory"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <div className="table-wrap-responsive">
              <table className="w-full min-w-full md:min-w-[640px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-sub uppercase">
                    <th className="p-2">Name</th>
                    <th className="p-2">Model</th>
                    <th className="p-2 text-right">Dim</th>
                    <th className="p-2 text-right">Docs</th>
                    <th className="p-2">Refresh</th>
                    <th className="p-2">Owner</th>
                    <th className="p-2 w-10">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id} className="border-t border-border">
                      <td className="p-2 font-mono text-xs">
                        <span className="block max-w-48 break-words">{c.name}</span>
                      </td>
                      <td className="p-2 text-sub text-xs">
                        <span className="block max-w-48 break-words">{c.embeddingModel}</span>
                      </td>
                      <td className="p-2 text-right font-mono text-xs">
                        {Number.isFinite(c.dim) ? c.dim : 0}
                      </td>
                      <td className="p-2 text-right font-mono text-xs">
                        {docsOf(c).toLocaleString()}
                        <CardDrawer docs={docsOf(c)} most={mostDocs} />
                      </td>
                      <td className="p-2 text-xs">
                        <span className="block max-w-48 break-words">
                          {c.refreshCadence ?? "—"}
                        </span>
                      </td>
                      <td className="p-2 text-xs">
                        <span className="flex max-w-48 items-center gap-2">
                          {c.owner && <PersonBadge name={c.owner} className="h-7 w-7 text-xs" />}
                          <span className="min-w-0 break-words">{c.owner ?? "—"}</span>
                        </span>
                      </td>
                      <td className="p-2">
                        <button
                          data-remove-row
                          onClick={(e) =>
                            removeFocusedRow(
                              e.currentTarget,
                              () => remove(c),
                              () => formRef.current?.querySelector<HTMLElement>("input")
                            )
                          }
                          aria-label={`Remove collection ${c.name}`}
                          className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
