"use client";

import { useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { ShieldHalf } from "lucide-react";
import Link from "@/components/motion/transition-link";
import { TickBox } from "@/components/ink/tick-box";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AiSafetyChecklist, Workspace } from "@/lib/stores/workspace-types";
import { generateAISafetyPrompts } from "@/lib/ai-prompts/ai-safety-checklist";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AI_SAFETY_ACTIONS } from "@/lib/history/event-actions";
import { countAttacks, openAttacksNote } from "@/lib/red-team/findings";
import { SECTIONS, checklistSummary, withItem, withSection } from "@/lib/ai-safety/checklist";
import { SECTION_ART } from "@/lib/ink/drawings/options/ai-safety-checklist";
import { SectionShield } from "./section-shield";

const CHECKLIST_ID = "aiSafetyChecklist:current"; // MUST match ai-safety-checklist.ts.
// Stable empty document when nothing's saved — avoids a re-render loop in the
// useMemo deps that read it.
const EMPTY: AiSafetyChecklist = { id: CHECKLIST_ID, checks: {} };
/** The items a red-team attack tests: an attack that still works is noted beside them. */
const ATTACK_ITEMS = ["injection-harm", "jailbreak"];

// Synced workspace singleton (was isolated localStorage), so MCP item toggles
// round-trip into the UI. `set(id, value)` mirrors the old store API.
// `setApplies` opens a section again, or closes it as not applying.
function useChecklist() {
  const stored = useWorkspaceStore(
    useShallow((s) => (s.aiSafetyChecklists ?? []).find((c) => c.id === CHECKLIST_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertAiSafetyChecklist);
  /** The list as stored now, not as this render saw it. */
  const current = () =>
    (useWorkspaceStore.getState().aiSafetyChecklists ?? []).find((c) => c.id === CHECKLIST_ID) ??
    EMPTY;
  return {
    saved: stored ?? EMPTY,
    set: (id: string, v: boolean) => upsert(withItem(current(), id, v)),
    setApplies: (sectionId: string, applies: boolean) =>
      upsert(withSection(current(), sectionId, applies)),
  };
}

/** The words of the box that closes a section; undefined for one every feature needs. */
const closeLabel = (sectionId: string) => SECTIONS.find((s) => s.id === sectionId)?.notApplicable;

export function AISafetyChecklistClient() {
  const { saved, set, setApplies } = useChecklist();
  const { checks } = saved;
  const { log } = useHistoryLogger("ai-safety-checklist");
  const exportRef = useRef<HTMLDivElement>(null);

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
        redTeamFindings: s.redTeamFindings,
        hallucinations: s.hallucinations,
      })
    )
  );

  // Only the checklist's own items count, as in the agent's list_state.
  const state = useMemo(() => checklistSummary(saved), [saved]);
  const done = state.checkedCount;
  const total = state.totalItems;
  const pct = Math.round((done / total) * 100);

  // Shown beside the item, whatever is ticked: whether an attack is about
  // this feature is for the person ticking to say, so the bar stays theirs.
  const attackNote = openAttacksNote(countAttacks(workspace.redTeamFindings ?? []));
  const noteOf = (itemId: string) => (ATTACK_ITEMS.includes(itemId) ? attackNote : null);

  const promptConfig = useMemo(
    () => ({
      toolName: "AI Safety Review Checklist",
      prompts: generateAISafetyPrompts(
        {
          checks,
          sections: state.sections.filter((sec) => sec.applies),
          notApplicable: state.sections.filter((sec) => !sec.applies).map((sec) => sec.title),
        },
        workspace
      ),
    }),
    [checks, state, workspace]
  );

  const csvData = {
    headers: ["Section", "Item", "Done", "Note", "OWASP 2026 risk"],
    rows: state.sections.flatMap((sec) =>
      sec.items.map((it) => [
        sec.title,
        it.text,
        sec.applies ? (it.checked ? "yes" : "no") : "doesn't apply",
        (sec.applies && noteOf(it.id)) || "",
        it.risks.join("; "),
      ])
    ),
  };

  return (
    <ToolPageWrapper
      toolId="ai-safety-checklist"
      title="AI Safety Review Checklist"
      description="Pre-launch checklist across data privacy, security, what the AI may do and look up, content, operations, and NIST RMF alignment."
    >
      <div ref={exportRef} className="space-y-4">
        <SectionCard
          title={`Completion: ${done}/${total} (${pct}%)`}
          icon={ShieldHalf}
          actions={
            <>
              <AiPromptGenerator config={promptConfig} />
              <ExportButton
                filename="ai-safety-checklist"
                csvData={csvData}
                jsonData={state}
                targetRef={exportRef}
              />
            </>
          }
        >
          <SectionShield sections={state.sections} />
          <div
            className="meter"
            role="progressbar"
            aria-label={`Checklist completion ${done} of ${total}`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="meter-fill bg-success" style={{ width: `${pct}%` }} />
          </div>
          {state.addedSince && <p className="mt-3 text-sm text-text">{state.addedSince}</p>}
        </SectionCard>

        {state.sections.map((sec) => (
          <SectionCard
            key={sec.id}
            // Whole, on two lines where a phone needs them: on the shield there it has no name.
            title={<span className="block whitespace-normal">{sec.title}</span>}
            art={SECTION_ART[sec.id]}
          >
            {closeLabel(sec.id) && (
              <ReadyFieldset className="mb-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded p-1.5 text-sm text-text hover:bg-surface-deep">
                  <input
                    className="peer sr-only"
                    type="checkbox"
                    checked={!sec.applies}
                    onChange={(e) => {
                      setApplies(sec.id, !e.target.checked);
                      log(AI_SAFETY_ACTIONS.ITEM_TOGGLED, { id: sec.id, on: e.target.checked });
                    }}
                  />
                  <TickBox
                    state={sec.applies ? "open" : "done"}
                    className="-my-0.5 rounded-sm peer-focus-visible:ring-2 peer-focus-visible:ring-accent"
                  />
                  {closeLabel(sec.id)}
                </label>
              </ReadyFieldset>
            )}
            {!sec.applies && (
              <p className="text-sm text-sub">
                These {sec.items.length} items don&apos;t count while the box is ticked.
              </p>
            )}
            <ul className="space-y-1" hidden={!sec.applies}>
              {sec.items.map((it) => {
                const checked = it.checked;
                const note = noteOf(it.id);
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      aria-label={it.text}
                      aria-describedby={note ? `note-${it.id}` : undefined}
                      onClick={() => {
                        set(it.id, !checked);
                        log(AI_SAFETY_ACTIONS.ITEM_TOGGLED, { id: it.id, on: !checked });
                      }}
                      className="flex items-center gap-2 w-full text-left rounded p-1.5 hover:bg-surface-deep"
                    >
                      <TickBox state={checked ? "done" : "open"} className="-my-0.5" />
                      <span className={`text-sm ${checked ? "text-sub" : "text-text"}`}>
                        {it.text}
                      </span>
                    </button>
                    {note && (
                      <p className="mb-1 ml-10 text-xs text-text">
                        <span id={`note-${it.id}`}>{note}</span>{" "}
                        <Link href="/ai-red-team" className="text-accent underline">
                          Open the red-team log
                        </Link>
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        ))}
      </div>
    </ToolPageWrapper>
  );
}
