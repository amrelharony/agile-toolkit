"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { Workflow, Plus, Trash2, Beaker, ChevronDown, ChevronRight } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { LongText } from "@/components/shared/long-text";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import type { AgentNode, AgentWorkflow, Workspace } from "@/lib/stores/workspace-types";
import { generateAgenticWorkflowPrompts } from "@/lib/ai-prompts/agentic-workflow";
import { plural } from "@/lib/charts/chart-text";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AGENTIC_WORKFLOW_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { useActiveLlm } from "@/lib/llm/use-active-llm";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { InkArt } from "@/components/ink/ink-art";
import { STEP_ART } from "@/lib/ink/drawings/options/agentic-workflow";
import { cn } from "@/lib/utils";
import { FlowMark, flowOf } from "./flow-line";

// Lazy-load — adapter chunks stay async for users who only sketch
// workflows without running them.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => (
      <div className="text-xs text-sub p-2 border border-border rounded">Loading panel…</div>
    ),
  }
);

const KIND_CHIP: Record<AgentNode["kind"], string> = {
  agent: "bg-accent/10 text-accent",
  tool: "bg-accent-3/10 text-accent-3",
  human: "bg-accent-green/10 text-accent-green",
  fallback: "bg-danger/10 text-danger",
  branch: "bg-accent-amber/10 text-accent-amber",
};
const KINDS: AgentNode["kind"][] = ["agent", "tool", "human", "fallback", "branch"];

export function AgenticWorkflowClient() {
  const workflows = useWorkspaceStore((s) => s.agentWorkflows ?? []);
  const nodes = useWorkspaceStore((s) => s.agentNodes ?? []);
  const upsertWf = useWorkspaceStore((s) => s.upsertAgentWorkflow);
  const removeWf = useWorkspaceStore((s) => s.removeAgentWorkflow);
  const upsertNode = useWorkspaceStore((s) => s.upsertAgentNode);
  const removeNode = useWorkspaceStore((s) => s.removeAgentNode);
  const { log } = useHistoryLogger("agentic-workflow");
  const exportRef = useRef<HTMLDivElement>(null);

  const [wfName, setWfName] = useState("");
  const [wfDesc, setWfDesc] = useState("");
  const [activeWfId, setActiveWfId] = useState<string>(workflows[0]?.id ?? "");
  const [nodeLabel, setNodeLabel] = useState("");
  const [nodeKind, setNodeKind] = useState<AgentNode["kind"]>("agent");
  const [nodeDesc, setNodeDesc] = useState("");
  // Which node's inline test panel is currently expanded. Only one open at
  // a time — running 5 concurrent streams from a single workflow page is
  // both an actual cost surprise and a UX confusion.
  const [testingNodeId, setTestingNodeId] = useState<string | null>(null);
  const llm = useActiveLlm();
  const wfFormRef = useRef<HTMLDivElement>(null);
  const wfNeeds = useRequiredBoxes(
    wfFormRef,
    { name: wfName },
    { name: "Enter the workflow's name." }
  );
  const stepFormRef = useRef<HTMLDivElement>(null);
  const stepNeeds = useRequiredBoxes(
    stepFormRef,
    { label: nodeLabel },
    { label: "Enter the step's label." }
  );

  /** Show a workflow's steps; "Enter the step's label." belonged to the one shown before. */
  function openWorkflow(id: string) {
    setActiveWfId(id);
    stepNeeds.reset();
  }

  function addWorkflow() {
    if (!wfNeeds.filled()) return;
    const wf: AgentWorkflow = {
      id: crypto.randomUUID(),
      name: wfName.trim(),
      description: wfDesc.trim() || undefined,
    };
    upsertWf(wf);
    log(AGENTIC_WORKFLOW_ACTIONS.WORKFLOW_ADDED, { name: wf.name });
    emitSignal({
      kind: "agentWorkflow.created",
      at: new Date().toISOString(),
      toolId: "agentic-workflow",
      payload: wf,
    });
    openWorkflow(wf.id);
    setWfName("");
    setWfDesc("");
  }

  function addNode() {
    if (!activeWfId || !stepNeeds.filled()) return;
    const n: AgentNode = {
      id: crypto.randomUUID(),
      workflowId: activeWfId,
      label: nodeLabel.trim(),
      kind: nodeKind,
      description: nodeDesc.trim() || undefined,
    };
    upsertNode(n);
    log(AGENTIC_WORKFLOW_ACTIONS.NODE_ADDED, { label: n.label, kind: n.kind });
    // BUG-RD3-agentic-workflow-1: also reset nodeKind to "agent" so a
    // one-off "tool" selection doesn't silently sticky-apply to every
    // subsequent node the user types — they had to notice the wrong
    // chip later and edit.
    setNodeLabel("");
    setNodeDesc("");
    setNodeKind("agent");
  }

  const activeWf = workflows.find((w) => w.id === activeWfId);
  const wfNodes = useMemo(
    () => nodes.filter((n) => n.workflowId === activeWfId),
    [nodes, activeWfId]
  );

  const flow = useMemo(() => flowOf(wfNodes), [wfNodes]);

  // Auto-select first workflow after hydration if none selected (race: initial
  // useState ran before persist rehydrated, so workflows[0] was undefined), and
  // when the open one is gone, deleted in another tab or by an agent.
  useEffect(() => {
    if (!activeWf && workflows.length > 0) setActiveWfId(workflows[0]!.id);
  }, [workflows, activeWf]);

  /** Where the keyboard goes once a list's last row is deleted: the box that adds the next. */
  const firstBox = (form: HTMLElement | null) => form?.querySelector<HTMLElement>("input");

  function deleteWorkflow(wf: AgentWorkflow) {
    const open = wf.id === activeWfId;
    const steps = nodes.filter((n) => n.workflowId === wf.id).length;
    removeRowWithUndo({
      name: wf.name,
      description: steps > 0 ? `With its ${plural(steps, "step")}.` : undefined,
      lists: ["agentWorkflows", "agentNodes"],
      remove: () => removeWf(wf.id),
      // The one on screen comes back to it.
      onUndone: () => open && openWorkflow(wf.id),
    });
    log(AGENTIC_WORKFLOW_ACTIONS.WORKFLOW_REMOVED, { id: wf.id });
    if (open) openWorkflow("");
  }

  function deleteNode(n: AgentNode) {
    removeRowWithUndo({
      name: n.label,
      lists: ["agentNodes"],
      remove: () => removeNode(n.id),
    });
    log(AGENTIC_WORKFLOW_ACTIONS.NODE_REMOVED, { id: n.id });
    if (testingNodeId === n.id) setTestingNodeId(null);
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
        agentWorkflows: s.agentWorkflows,
        agentNodes: s.agentNodes,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Agentic Workflow Designer",
      prompts: generateAgenticWorkflowPrompts({ workflow: activeWf, nodes: wfNodes }, workspace),
    }),
    [activeWf, wfNodes, workspace]
  );

  const csvData = {
    headers: ["Workflow", "Step", "Kind", "Description"],
    rows: wfNodes.map((n) => [activeWf?.name ?? "", n.label, n.kind, n.description ?? ""]),
  };

  return (
    <ToolPageWrapper
      toolId="agentic-workflow"
      title="Agentic Workflow Designer"
      description="Sketch agent flows: agent steps, tools, fallbacks, and human-in-the-loop checkpoints, all in a flat node list."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard title="Workflows" icon={Workflow}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <div
              ref={wfFormRef}
              className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] items-start gap-2"
            >
              <Field label="Workflow name" hideLabel error={wfNeeds.missing.name}>
                {(field) => (
                  <Input
                    {...field}
                    aria-required
                    placeholder="Workflow name"
                    value={wfName}
                    onChange={(e) => setWfName(e.target.value)}
                  />
                )}
              </Field>
              <Input
                placeholder="Description (optional)"
                aria-label="Workflow description (optional)"
                value={wfDesc}
                onChange={(e) => setWfDesc(e.target.value)}
              />
              <Button onClick={addWorkflow} className="gap-1">
                <Plus className="w-4 h-4" />
                Create
              </Button>
            </div>
          </ReadyFieldset>
          {workflows.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {workflows.map((wf) => (
                <li
                  key={wf.id}
                  className={`inline-flex items-center text-xs rounded border ${wf.id === activeWfId ? "bg-accent/20 border-accent text-accent" : "bg-surface-deep border-border text-sub"}`}
                >
                  <button
                    type="button"
                    onClick={() => openWorkflow(wf.id)}
                    aria-pressed={wf.id === activeWfId}
                    className="px-2 py-1 text-left hover:text-text [overflow-wrap:anywhere]"
                  >
                    {wf.name}
                  </button>
                  <button
                    type="button"
                    data-remove-row
                    onClick={(e) =>
                      removeFocusedRow(
                        e.currentTarget,
                        () => deleteWorkflow(wf),
                        () => firstBox(wfFormRef.current)
                      )
                    }
                    className="pr-2 py-1 text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                    aria-label={`Remove workflow ${wf.name}`}
                  >
                    <Trash2 className="w-3 h-3 inline" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        {activeWf && (
          <SectionCard
            title={`Steps in "${activeWf.name}" (${wfNodes.length})`}
            icon={Workflow}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename={`workflow-${activeWf.name}`}
                  csvData={csvData}
                  jsonData={{ workflow: activeWf, nodes: wfNodes }}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <div
              ref={stepFormRef}
              className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] items-start gap-2"
            >
              <Field label="Step label" hideLabel error={stepNeeds.missing.label}>
                {(field) => (
                  <Input
                    {...field}
                    aria-required
                    placeholder="Step label"
                    value={nodeLabel}
                    onChange={(e) => setNodeLabel(e.target.value)}
                  />
                )}
              </Field>
              <Select value={nodeKind} onValueChange={(v) => setNodeKind(v as AgentNode["kind"])}>
                <SelectTrigger aria-label="Step kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      <span className="flex items-center gap-2">
                        <InkArt drawing={STEP_ART[k]} still className="h-6 w-6 shrink-0" />
                        {k}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button onClick={addNode} className="gap-1">
                <Plus className="w-4 h-4" />
                Add step
              </Button>
            </div>
            <Textarea
              placeholder="Description (optional)"
              aria-label="Step description (optional)"
              value={nodeDesc}
              onChange={(e) => setNodeDesc(e.target.value)}
              className="mt-2"
              rows={2}
            />
            <ol className="mt-4">
              {wfNodes.map((n, i) => {
                const isTesting = testingNodeId === n.id;
                const isAgent = n.kind === "agent";
                // Compose the per-step prompt by joining label + description.
                // Description is optional; without it the model only sees the
                // label, which is often enough for quick iteration.
                const stepPrompt = [n.label, n.description?.trim()].filter(Boolean).join("\n\n");
                return (
                  <li
                    key={n.id}
                    className={cn(
                      "relative pb-6 last:pb-0",
                      flow[i].side ? "pl-[4.5rem] sm:pl-24" : "pl-12 sm:pl-14"
                    )}
                  >
                    <FlowMark kind={n.kind} place={flow[i]} rich={wfNodes.length <= 40} />
                    <div className="ink-box @container">
                      {/* In a narrow card the step's words take their own line: beside
                        the buttons they had room for three letters. */}
                      <div className="flex min-h-10 flex-wrap items-center gap-x-1.5 gap-y-2 p-2 @md:flex-nowrap @md:gap-x-2">
                        <span className="shrink-0 font-mono text-xs text-sub @md:min-w-6">
                          #{i + 1}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 text-xs font-bold",
                            KIND_CHIP[n.kind]
                          )}
                        >
                          {n.kind}
                        </span>
                        <div className="order-last w-full min-w-0 @md:order-none @md:w-auto @md:flex-1">
                          <p className="text-sm text-text">{n.label}</p>
                          {n.description && (
                            <p className="text-xs text-sub whitespace-pre-wrap">
                              <LongText
                                text={n.description}
                                max={300}
                                of={`the description of ${n.label}`}
                              />
                            </p>
                          )}
                        </div>
                        {/* Test step button — agent-kind only. Other node kinds
                          aren't executable as LLM prompts (tool steps call
                          external code; human steps need a person; fallbacks
                          are reactive; branches are routers). */}
                        {isAgent && (
                          <button
                            type="button"
                            onClick={() => setTestingNodeId(isTesting ? null : n.id)}
                            disabled={!llm.isReady}
                            className="ml-auto shrink-0 inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-border text-sub hover:text-accent hover:border-accent/40 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-sub disabled:hover:border-border"
                            title={
                              !llm.isReady
                                ? "Configure an AI provider in settings to test this step"
                                : isTesting
                                  ? "Hide test panel"
                                  : "Run this step's prompt against your BYOK provider"
                            }
                            aria-label={isTesting ? "Hide test panel" : "Test step"}
                            aria-expanded={isTesting}
                          >
                            {isTesting ? (
                              <ChevronDown className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-3 h-3" aria-hidden="true" />
                            )}
                            <Beaker className="hidden w-3 h-3 @md:block" aria-hidden="true" />
                            Test
                          </button>
                        )}
                        <button
                          type="button"
                          data-remove-row
                          onClick={(e) =>
                            removeFocusedRow(
                              e.currentTarget,
                              () => deleteNode(n),
                              () => firstBox(stepFormRef.current)
                            )
                          }
                          aria-label={`Remove step: ${n.label}`}
                          className={`${isAgent ? "" : "ml-auto "}shrink-0 text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center pointer-coarse:-mr-2`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                      {isAgent && isTesting && llm.isReady && (
                        <div className="px-2 pb-2">
                          <AiRunPanel prompt={stepPrompt} toolName={`Agentic step: ${n.label}`} />
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
