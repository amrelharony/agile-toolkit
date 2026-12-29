"use client";

/**
 * A workshop run's header (P3.8 a2): what it's about (required), the day it
 * ran, how many people, and the question it works on, which Ask Amr can
 * word for the title (or, with AI off, the card's own question, its
 * [bracket] filled with the title). A picked wording replaces the question
 * with Undo. Each field saves when it is left.
 */

import { useId, useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { Balloon } from "@/components/ink/balloon";
import { BlurInput, BlurTextarea } from "@/components/shared/blur-fields";
import type { AiSource } from "@/lib/ai/task-types";
import {
  LS_INVITE_GOAL_MAX,
  lsInviteTask,
  type LsInviteInput,
} from "@/lib/ai/tasks/liberating-structures.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { isRunDay } from "@/lib/liberating-structures/run-head";
import {
  RUN_PEOPLE_MAX,
  RUN_PEOPLE_MIN,
  oneLine,
  shortText,
} from "@/lib/liberating-structures/runs";
import { LS_RUN_INVITE_AI_SENDS } from "@/lib/site/workshop-disclosure";
import { TOOL_TEXT_MAX, WORKSHOP_INVITE_MAX, type WorkshopRun } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import type { RunHandle } from "./run-handle";
import { INVITE_ASK_LABEL, INVITE_FALLBACK_LABEL } from "./components/invite-panel";

/** Said when the title is emptied: a run always says what it's about. */
export const RUN_TITLE_NEEDED = "Say what the run is about: the title can't be empty.";
export const RUN_PEOPLE_RANGE = `People: a whole number from ${RUN_PEOPLE_MIN} to ${RUN_PEOPLE_MAX.toLocaleString("en-GB")}.`;
/** Said when the day typed is before 2000. */
export const RUN_DAY_YEAR = "Day: check the year. It wasn't saved.";

/** One field's label and control, stacked. */
function Labelled({
  id,
  label,
  children,
  className,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className ?? "min-w-0 space-y-1"}>
      <label htmlFor={id} className="text-xs font-medium text-sub">
        {label}
      </label>
      {children}
    </div>
  );
}

export function RunHeader({ handle }: { handle: RunHandle }) {
  const { run, write, done } = handle;
  const ai = useToolAi(lsInviteTask);
  const ids = { title: useId(), date: useId(), people: useId(), invite: useId() };
  const problemId = useId();
  const [problem, setProblem] = useState<string | null>(null);
  /** Bumped to put a box back to what is saved after a refusal, so it never shows what wasn't kept. */
  const [tries, setTries] = useState({ title: 0, date: 0, people: 0 });
  const [drafts, setDrafts] = useState<{ items: string[]; source: AiSource } | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const sends = ai.available || ai.reason === "loading";

  const patch = (fn: (r: WorkshopRun) => WorkshopRun) => {
    const w = write((cur, now) => ({ ...fn(cur), updatedAt: now }));
    setProblem(w.ok ? null : w.message);
  };

  const refuse = (box: keyof typeof tries, why: string) => {
    setProblem(why);
    setTries((t) => ({ ...t, [box]: t[box] + 1 }));
  };

  const setInvite = (text: string) => {
    const invite = cutText(oneLine(text), WORKSHOP_INVITE_MAX);
    patch((r) => {
      const { invite: _was, ...rest } = r;
      void _was;
      return invite ? { ...rest, invite } : rest;
    });
  };

  const input = (): LsInviteInput => ({
    structureId: run.structureId,
    goal: oneLine(run.title).slice(0, LS_INVITE_GOAL_MAX),
    context: "",
    ...(run.people ? { people: run.people } : {}),
  });

  const pick = (text: string, source: AiSource) => {
    const before = handle.read()?.invite ?? "";
    if (oneLine(text) !== before) {
      let put: string | undefined;
      undoable({
        label: "Replaced the run's question",
        id: `ls-run-invite-${run.id}`,
        apply: () => {
          setInvite(text);
          put = handle.read()?.invite;
        },
        revert: () => {
          if (stillSaved(handle.read()?.invite, put, "the run's question", before || undefined))
            setInvite(before);
        },
      });
    }
    handle.log(LIBERATING_STRUCTURES_ACTIONS.INVITE_ACCEPTED, {
      structureId: run.structureId,
      source,
    });
    setDrafts(null);
    document.getElementById(ids.invite)?.focus();
  };

  if (done) {
    return (
      <div className="space-y-1 text-sm text-text">
        {run.invite && (
          <Balloon tone="accent2">
            <blockquote className="min-w-0 break-words font-medium">{run.invite}</blockquote>
          </Balloon>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_minmax(0,7rem)]">
        <Labelled id={ids.title} label="What it's about">
          <BlurInput
            key={tries.title}
            id={ids.title}
            value={run.title}
            maxLength={TOOL_TEXT_MAX.short}
            placeholder="e.g. Releases slip every sprint"
            aria-describedby={problem ? problemId : undefined}
            onCommit={(text) => {
              const title = cutText(oneLine(text), TOOL_TEXT_MAX.short);
              if (!title) {
                refuse("title", RUN_TITLE_NEEDED);
                return;
              }
              patch((r) => ({ ...r, title }));
            }}
          />
        </Labelled>
        <Labelled id={ids.date} label="Day">
          <BlurInput
            key={tries.date}
            id={ids.date}
            type="date"
            value={run.date ?? ""}
            aria-describedby={problem ? problemId : undefined}
            onCommit={(text) => {
              const day = text.trim();
              // A year left half typed ("0202") is a real day too.
              if (day && (!isRunDay(day) || day < "2000-01-01")) {
                refuse("date", RUN_DAY_YEAR);
                return;
              }
              patch((r) => {
                const { date: _was, ...rest } = r;
                void _was;
                return day ? { ...rest, date: day } : rest;
              });
            }}
          />
        </Labelled>
        <Labelled id={ids.people} label="People">
          <BlurInput
            key={tries.people}
            id={ids.people}
            type="number"
            inputMode="numeric"
            min={RUN_PEOPLE_MIN}
            max={RUN_PEOPLE_MAX}
            step={1}
            value={run.people ? String(run.people) : ""}
            aria-describedby={problem ? problemId : undefined}
            onCommit={(text) => {
              const t = text.trim();
              const n = Number(t);
              if (t && (!/^\d+$/.test(t) || n < RUN_PEOPLE_MIN || n > RUN_PEOPLE_MAX)) {
                refuse("people", `${RUN_PEOPLE_RANGE} “${shortText(t, 12)}” wasn't saved.`);
                return;
              }
              patch((r) => {
                const { people: _was, ...rest } = r;
                void _was;
                return t ? { ...rest, people: n } : rest;
              });
            }}
          />
        </Labelled>
      </div>
      <Labelled id={ids.invite} label="The question">
        <BlurTextarea
          oneLine
          id={ids.invite}
          value={run.invite ?? ""}
          maxLength={WORKSHOP_INVITE_MAX}
          placeholder="e.g. What's in the way of shipping on time?"
          onCommit={setInvite}
        />
      </Labelled>
      <div ref={askRef} className="min-w-0">
        <AiButton
          task={lsInviteTask}
          input={input}
          label={INVITE_ASK_LABEL}
          fallbackLabel={INVITE_FALLBACK_LABEL}
          disabledReason={oneLine(run.title) ? null : RUN_TITLE_NEEDED}
          onResult={(data, meta) => setDrafts({ items: data.invitations, source: meta.source })}
        />
      </div>
      {sends && <p className="text-xs text-sub">{LS_RUN_INVITE_AI_SENDS}</p>}
      {drafts && (
        <AiSuggestions
          items={drafts.items}
          source={drafts.source}
          title="Ways to ask it"
          acceptLabel="Use"
          pickOne
          onAccept={(text) => pick(text, drafts.source)}
          onDismiss={() => setDrafts(null)}
          returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
        />
      )}
      {problem && (
        <p id={problemId} role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
