"use client";

/**
 * An A3 on one screen, phone first, a card per section in the order the
 * thinking goes: why it matters, where we are, where we want to be, why it
 * happens, what we'll change, did it work, and what's next. Under it, the
 * checks of what's still missing before it can be called done (no AI: each
 * line clears as its field is filled).
 *
 * Ask Amr suggests countermeasures from the cause, through Root Cause's own
 * task. Several can be added (an A3 has several rows), each with Undo, its
 * check landing in the row's "expect". Example A3s show no AI buttons.
 */

import { useId, useRef } from "react";
import { CircleAlert, ListChecks } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { AmrBeside } from "@/components/shared/amr-still";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { SectionCard } from "@/components/shared/section-card";
import { countermeasureTask } from "@/lib/ai/tasks/root-cause.lite";
import { a3CountermeasureInput } from "@/lib/improve/ai-input";
import { STEP_REFUSAL_TEXT, a3Gaps, type StepDone } from "@/lib/improve/model";
import { A3_PLACES } from "@/lib/ink/drawings/options/improve";
import { AMR_ALL_DONE } from "@/lib/mascot/pictures/all-done";
import {
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type Improvement,
  type RootCauseAnalysis,
} from "@/lib/stores/workspace-types";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { A3Sheet } from "./a3-sheet";
import { AnalysisLink } from "./analysis-link";
import { ConditionFields, FieldLabel, ItemStatusSelect } from "./fields";
import { Readings } from "./readings";
import { StepList } from "./step-list";
import type { ItemActions } from "./use-item-actions";
import { useStepIdeas } from "./use-step-ideas";

/** Ask Amr's ideas for the next step, and the ones picked (exported for its tests). */
export function CountermeasureIdeas({
  item,
  analysis,
  actions,
}: {
  item: Improvement;
  analysis: RootCauseAnalysis | undefined;
  actions: ItemActions;
}) {
  const askRef = useRef<HTMLDivElement>(null);
  const announce = useAnnounce();
  const ideas = useStepIdeas<{ text: string; check: string }>();
  const { suggested } = ideas;
  const input = a3CountermeasureInput(item, analysis);
  const full = item.steps.length >= TOOL_LIST_MAX.improveSteps;
  return (
    <div className="space-y-2">
      <div ref={askRef}>
        <AiButton
          task={countermeasureTask}
          input={() =>
            input ?? { problem: item.title, rootCause: item.title, whys: [], causes: [] }
          }
          disabledReason={
            full ? STEP_REFUSAL_TEXT.list_full : input ? null : "Write why it happens first."
          }
          label="Ask Amr for countermeasures"
          fallbackLabel="Ideas without AI"
          onResult={(data, meta) => {
            ideas.show(data.countermeasures, meta.source);
            const n = data.countermeasures.length;
            announce(
              `${n} possible ${n === 1 ? "countermeasure" : "countermeasures"} below. Add the ones that fit.`
            );
          }}
        />
      </div>
      {suggested && suggested.items.length > 0 && (
        <AiSuggestions
          items={suggested.items}
          itemKey={ideas.itemKey}
          source={suggested.source}
          title="Possible countermeasures"
          acceptLabel="Add"
          render={(c) => ({ title: c.text, detail: `Check: ${c.check}` })}
          onAccept={(c) => {
            ideas.settle(c, actions.addStep({ text: c.text, expect: c.check }, { fromAi: true }));
          }}
          onDismiss={ideas.close}
          returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
        />
      )}
      {ideas.refusal && (
        <p role="alert" className="text-xs text-danger">
          {ideas.refusal}
        </p>
      )}
    </div>
  );
}

export function A3View({
  item,
  analyses,
  done,
  actions,
}: {
  item: Improvement;
  analyses: readonly RootCauseAnalysis[];
  done: StepDone;
  actions: ItemActions;
}) {
  const ids = useId();
  const linked = item.rootCauseId ? analyses.find((a) => a.id === item.rootCauseId) : undefined;
  const gaps = a3Gaps(item, { analysis: linked, done });

  return (
    <div className="space-y-4">
      <A3Sheet item={item} analysis={linked} done={done} />

      <SectionCard title="1. Why it matters" art={A3_PLACES[0]}>
        <FieldLabel htmlFor={`${ids}-why`}>Why this matters now, and to whom</FieldLabel>
        <BlurTextarea
          id={`${ids}-why`}
          rows={3}
          value={item.background}
          maxLength={TOOL_TEXT_MAX.text}
          placeholder="What it costs the team or its users while it stays as it is."
          onCommit={(text) => actions.setText("background", text)}
        />
      </SectionCard>

      <SectionCard title="2. Where we are" art={A3_PLACES[1]}>
        <ConditionFields
          condition={item.current}
          wordsLabel="Where things stand today"
          wordsPlaceholder="Releases wait about six days after merge."
          dateLabel="As of"
          onChange={(patch) => actions.setCondition("current", patch)}
        />
      </SectionCard>

      <SectionCard title="3. Where we want to be" art={A3_PLACES[2]}>
        <ConditionFields
          condition={item.target}
          wordsLabel="Where you want things to be"
          wordsPlaceholder="Most changes reach production the day after merge."
          dateLabel="By when"
          onChange={(patch) => actions.setCondition("target", patch)}
        />
      </SectionCard>

      <SectionCard title="4. Why it happens" art={A3_PLACES[3]}>
        <div className="space-y-3">
          <div>
            <FieldLabel htmlFor={`${ids}-cause`}>The cause, in a sentence or two</FieldLabel>
            <BlurTextarea
              id={`${ids}-cause`}
              rows={3}
              value={item.analysis ?? ""}
              maxLength={TOOL_TEXT_MAX.text}
              placeholder="Write it here, or link a Root Cause analysis below."
              onCommit={(text) => actions.setText("analysis", text)}
            />
          </div>
          <AnalysisLink item={item} analyses={analyses} actions={actions} />
        </div>
      </SectionCard>

      <SectionCard title="5. What we'll change" art={A3_PLACES[4]}>
        <StepList
          item={item}
          done={done}
          actions={actions}
          heading="Countermeasures"
          ai={
            actions.example ? undefined : (
              <CountermeasureIdeas item={item} analysis={linked} actions={actions} />
            )
          }
        />
      </SectionCard>

      <SectionCard title="6. Did it work?" art={A3_PLACES[5]}>
        <div className="space-y-4">
          <Readings item={item} actions={actions} />
          <div>
            <FieldLabel htmlFor={`${ids}-check`}>What the check showed</FieldLabel>
            <BlurTextarea
              id={`${ids}-check`}
              rows={3}
              value={item.check ?? ""}
              maxLength={TOOL_TEXT_MAX.text}
              placeholder="Once the countermeasures are done: what the new readings say."
              onCommit={(text) => actions.setText("check", text)}
            />
          </div>
        </div>
      </SectionCard>

      <SectionCard title="7. What's next" art={A3_PLACES[6]}>
        <div className="space-y-3">
          <div>
            <FieldLabel htmlFor={`${ids}-next`}>What happens next</FieldLabel>
            <BlurTextarea
              id={`${ids}-next`}
              rows={2}
              value={item.followUp ?? ""}
              maxLength={TOOL_TEXT_MAX.text}
              placeholder="Keep it, spread it to other teams, or try something else."
              onCommit={(text) => actions.setText("followUp", text)}
            />
          </div>
          <ItemStatusSelect value={item.status} onChange={actions.setStatus} />
        </div>
      </SectionCard>

      <section
        aria-labelledby={`${ids}-gaps`}
        className="space-y-2 rounded-lg border border-border bg-card px-4 py-3"
      >
        <h3 id={`${ids}-gaps`} className="flex items-center gap-2 text-sm font-semibold text-text">
          <ListChecks className="h-4 w-4 text-accent" aria-hidden="true" />
          Before you call it done
        </h3>
        {gaps.length === 0 ? (
          <AmrBeside picture={AMR_ALL_DONE}>
            <p className="text-sm text-success">Nothing is missing: every check is met.</p>
          </AmrBeside>
        ) : (
          <ul className="space-y-1" aria-label="What's still missing">
            {gaps.map((g) => (
              <li key={g.id} className="flex items-start gap-2 text-sm text-text">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                {g.text}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
