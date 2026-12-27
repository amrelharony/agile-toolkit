"use client";

import { useRef, useState } from "react";
import { addDays, format, parseISO } from "date-fns";
import Link from "@/components/motion/transition-link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Exercise } from "@/lib/decisions/exercises";
import type { NewDecision } from "./decision-form";
import { DECISION_TITLE_MAX, NAME_MAX } from "./view";

export function ExerciseDraft({
  exercise,
  today,
  disabled,
  onSave,
}: {
  exercise: Exercise;
  today: string;
  disabled: boolean;
  onSave: (values: NewDecision) => void;
}) {
  const [phase, setPhase] = useState<"start" | "edit" | "done">("start");
  const [title, setTitle] = useState(exercise.example);
  const [owner, setOwner] = useState("");
  const [review, setReview] = useState(() => format(addDays(parseISO(today), 7), "yyyy-MM-dd"));
  const starter = useRef<HTMLButtonElement>(null);
  const backClass =
    "inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4";
  return (
    <section
      aria-labelledby="exercise-title"
      className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-6"
    >
      <h2 id="exercise-title" className="font-display text-lg font-semibold text-text">
        {exercise.heading}
      </h2>
      <p className="text-sm leading-relaxed text-sub">{exercise.question}</p>
      {phase === "start" && (
        <>
          <p className="text-sm text-sub">
            Adapt the example in this tab. Nothing goes into your log until you save.
          </p>
          <Button
            type="button"
            ref={starter}
            disabled={disabled}
            onClick={() => {
              setPhase("edit");
              document.dispatchEvent(
                new CustomEvent("ae:outcome", {
                  detail: { action: "started", content: "decision-log" },
                })
              );
            }}
          >
            Start a decision draft
          </Button>
        </>
      )}
      {phase === "edit" && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled || !title.trim() || !owner.trim() || !review || review < today) return;
            onSave({
              title: title.trim(),
              context: [
                exercise.heading,
                exercise.question,
                `Owner: ${owner.trim()}`,
                `Review date: ${review}`,
              ].join("\n"),
              template: "adr",
              status: "proposed",
              decision: "",
              date: today,
            });
            setPhase("done");
          }}
        >
          <Field label="Proposed decision" required>
            {(props) => (
              <Textarea
                {...props}
                required
                rows={3}
                maxLength={DECISION_TITLE_MAX}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Owner" required>
              {(props) => (
                <Input
                  {...props}
                  required
                  maxLength={NAME_MAX}
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                />
              )}
            </Field>
            <Field label="Review date" required>
              {(props) => (
                <Input
                  {...props}
                  type="date"
                  required
                  min={today}
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                />
              )}
            </Field>
          </div>
          {disabled && (
            <p role="status">Finish or cancel your other draft before saving this one.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={disabled || !title.trim() || !owner.trim() || !review || review < today}
            >
              Save proposal
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTitle(exercise.example);
                setOwner("");
                setReview(format(addDays(parseISO(today), 7), "yyyy-MM-dd"));
                setPhase("start");
                requestAnimationFrame(() => starter.current?.focus());
              }}
            >
              Cancel draft
            </Button>
          </div>
        </form>
      )}
      {phase === "done" && <p role="status">Proposal added to your Decision Log.</p>}
      <div>
        {exercise.href.startsWith("/") ? (
          <Link className={backClass} href={exercise.href} prefetch={false}>
            {exercise.label}
          </Link>
        ) : (
          <a className={backClass} href={exercise.href}>
            {exercise.label}
          </a>
        )}
      </div>
    </section>
  );
}
