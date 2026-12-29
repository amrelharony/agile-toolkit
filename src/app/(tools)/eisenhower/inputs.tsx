"use client";

import { MethodInputControl, MethodInputs } from "@/components/prioritization/method-inputs";
import type { MethodInputsSlotProps } from "@/components/prioritization/method-tool";
import { useToday } from "@/hooks/use-today";
import { eisenhowerQuadrant } from "@/lib/prioritization/methods/eisenhower";
import { MatrixMiniature } from "./matrix-art";
import { bothAnswered, previewText } from "./model";

/** An answer as the miniature takes it. */
const yes = (v: number | string | undefined) => (v === undefined ? undefined : v === "true");

/**
 * The task form's inputs (add and edit): Important? and Urgent? as Yes/No
 * choices, both unset until answered; an optional due date, which can be in
 * the past; and, once both answers say Delegate (or a name is already set),
 * who takes it from the roster. A line under them says where the task
 * goes and why ("Urgent because it's due tomorrow, so it goes to Do.").
 */
export function EisenhowerInputs({ method, draft, update, errors, size }: MethodInputsSlotProps) {
  const today = useToday();
  const delegate = method.inputs.find((i) => i.key === "delegateTo");
  // As the preview: a near due date doesn't stand in for the Urgent answer.
  const showDelegate =
    (bothAnswered(draft) && eisenhowerQuadrant(draft, today) === "delegate") ||
    draft.delegateTo !== undefined;
  const started = ["important", "urgent", "dueAt"].some((k) => draft[k] !== undefined);
  return (
    <div className="space-y-4">
      <MethodInputs
        method={method}
        draft={draft}
        update={update}
        errors={errors}
        size={size}
        only={["important", "urgent", "dueAt"]}
        // Three across don't fit a pane, where a task is edited.
        className={size === "md" ? "lg:grid-cols-3" : undefined}
      />
      {showDelegate && delegate && (
        <MethodInputControl
          input={delegate}
          value={draft.delegateTo}
          error={errors.delegateTo}
          size={size}
          onChange={(v) => update({ delegateTo: v })}
        />
      )}
      <div className="flex items-center gap-4">
        {/* A task being edited sits in the matrix already. */}
        {size === "md" && (
          <MatrixMiniature
            important={yes(draft.important)}
            urgent={yes(draft.urgent)}
            quadrant={bothAnswered(draft) ? eisenhowerQuadrant(draft, today) : null}
          />
        )}
        <div className="min-w-0">
          {/* A live region only once something is answered: the form resets
              after Add, and the reset's "Answer both questions…" would
              otherwise be read out over the "Added …" announcement. */}
          <p role="status" className={started ? "text-sm text-text" : "sr-only"}>
            {started ? previewText(draft, today) : ""}
          </p>
          {!started && <p className="text-sm text-sub">{previewText(draft, today)}</p>}
        </div>
      </div>
    </div>
  );
}
