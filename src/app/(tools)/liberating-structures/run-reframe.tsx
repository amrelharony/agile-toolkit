"use client";

/**
 * The Lightning Decision Jam's "How might we" (P3.8 a2): Ask Amr to reframe
 * the top problems (most votes first, those no question answers yet) as
 * questions, or, with AI off or unwanted, Reframe without AI (our own
 * template). Nothing is written until the person keeps a suggestion: each
 * kept one becomes a line of "How might we" answering its problem, with
 * Undo. When the section is full, a suggestion stays (and says why).
 *
 * The task's input holds only the problems' ids and words, never an owner;
 * the line beside the button says so while it will send. In a live room
 * only the host's AI runs, on the run's own lines, never a phone's answer,
 * and nothing reaches the room's screen: the suggestions are the host's to
 * keep.
 */

import { useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import type { AiSource } from "@/lib/ai/task-types";
import {
  lsReframeTask,
  reframesFor,
  type LsReframeInput,
} from "@/lib/ai/tasks/liberating-structures.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { captureSection } from "@/lib/liberating-structures/capture";
import {
  formatOfRun,
  itemsOf,
  problemsToReframe,
  roomIn,
  shortText,
  withReframe,
} from "@/lib/liberating-structures/runs";
import { LS_REFRAME_AI_SENDS } from "@/lib/site/workshop-disclosure";
import { undoable } from "@/lib/utils/undoable";
import type { RunHandle } from "./run-handle";

export const REFRAME_ASK_LABEL = "Ask Amr to reframe";
export const REFRAME_FALLBACK_LABEL = "Reframe without AI";
/** Why the reframe waits. */
export const REFRAME_NO_PROBLEMS = "Add a problem first: each one is reframed as a question.";
export const REFRAME_FULL = "“How might we” is full. Delete a line there to add another.";
export const REFRAME_ALL_DONE = "Every problem has a question already.";

interface Drafts {
  items: { id: string; text: string }[];
  source: AiSource;
}

export function RunReframe({ handle }: { handle: RunHandle }) {
  const { run, write } = handle;
  const ai = useToolAi(lsReframeTask);
  const [drafts, setDrafts] = useState<Drafts | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const def = captureSection(formatOfRun(run), "hmw");
  if (!def) return null;
  const room = roomIn(run, def);
  const todo = problemsToReframe(run);
  const hasProblems = itemsOf(run, "problems").some((i) => i.text.trim());
  const reason = !hasProblems
    ? REFRAME_NO_PROBLEMS
    : todo.length === 0
      ? REFRAME_ALL_DONE
      : room === 0
        ? REFRAME_FULL
        : null;
  const sends = ai.available || ai.reason === "loading";

  // The top problems, as many as the section has room for.
  const input = (): LsReframeInput => ({
    problems: todo.slice(0, Math.max(1, room)).map((p) => ({ id: p.id, text: p.text.trim() })),
  });

  /** Keep one: a line answering its problem, with Undo; false keeps the suggestion. */
  const keep = (item: { id: string; text: string }): boolean => {
    let added: string | null = null;
    let refused: "full" | "gone" | "there" | null = null;
    const w = write((cur, now) => {
      const out = withReframe(cur, item.id, item.text, now);
      if ("refused" in out) {
        refused = out.refused;
        return null;
      }
      added = out.itemId;
      return out.run;
    });
    if (refused === "there") return true;
    if (!w.ok || !added) {
      setNote(
        refused === "gone"
          ? "That problem isn't in the run any more."
          : refused === "full"
            ? REFRAME_FULL
            : ((w.ok ? null : w.message) ?? REFRAME_FULL)
      );
      return false;
    }
    setNote(null);
    const itemId: string = added;
    undoable({
      label: `Added “${shortText(item.text, 40)}”`,
      // One toast for the section's keeps: its Undo takes back each one, newest first.
      id: `ls-accept-${run.id}-hmw`,
      kind: "success",
      // The line went in with the write above; Undo takes it out again.
      apply: () => {},
      revert: () => {
        write((cur, now) => ({
          ...cur,
          sections: { ...cur.sections, hmw: itemsOf(cur, "hmw").filter((i) => i.id !== itemId) },
          updatedAt: now,
        }));
      },
    });
    return true;
  };

  return (
    <div className="space-y-2">
      <div ref={askRef} className="min-w-0">
        <AiButton
          task={lsReframeTask}
          input={input}
          label={REFRAME_ASK_LABEL}
          fallbackLabel={REFRAME_FALLBACK_LABEL}
          disabledReason={reason}
          onResult={(data, meta) => {
            const sent = input();
            setNote(null);
            setDrafts({ items: reframesFor(sent, data), source: meta.source });
          }}
        />
      </div>
      {/* Said only while the button sends to the AI service (or may, while
          that is still being worked out): without AI nothing leaves. */}
      {sends && <p className="text-xs text-sub">{LS_REFRAME_AI_SENDS}</p>}
      {drafts && (
        <AiSuggestions
          items={drafts.items}
          itemKey={(i) => i.id}
          render={(i) => i.text}
          source={drafts.source}
          title="Questions to keep"
          acceptLabel="Keep"
          onAccept={(i) => keep(i)}
          onAcceptAll={(items) => {
            const refused: number[] = [];
            items.forEach((i, at) => {
              if (!keep(i)) refused.push(at);
            });
            return refused;
          }}
          onDismiss={() => setDrafts(null)}
          returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
        />
      )}
      {note && (
        <p role="status" className="text-xs text-warning">
          {note}
        </p>
      )}
    </div>
  );
}
