"use client";

/**
 * A participant's answers to a grid round (Quick Vote's 2×2 and XY plot,
 * and pin on a picture): per item, one spot on a P × P grid, the answer to
 * the first question across (lowest on the left) and to the second up
 * (highest at the top). The pair round's own draft comes out of it
 * (`pairDraftKey(item, "first" | "second")`), so the room counts it
 * exactly as Kano's two questions.
 *
 * Each item's grid is one radio group with a roving tab stop: the arrow
 * keys move the spot in two directions and pick it, Space picks, and Enter
 * sends. Every cell has its own name on its grid ("Across: High, up: Low";
 * on a picture, "Column 4 of 5, row 2 of 5"). Nothing is picked to start
 * with. On a 2×2 or XY plot, "Answer as two questions" switches to the
 * kit's `PairAnswerForm`, which gives the same draft. A picture offers no
 * such switch: its two questions are only "Across" and "Up" counted from
 * the bottom, without the picture, while everything else on a pin names
 * rows from the top, so answers there would come out upside down; its grid
 * already works with the arrow keys.
 *
 * A picture's grid sits on the picture: a built-in drawing everywhere, the
 * host's own picture only on the host's screen (phones read "Look at the
 * shared screen for the picture."). Cells are 44 px at least, and a 5 × 5
 * grid fits a 375 px phone. Callers key it by round id.
 */

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { focusFirstInvalid } from "@/lib/utils/form";
import { pairDraftKey, type PairDraft, type PairSheet } from "@/lib/realtime/vote-room/pair";
import { OWN_PICTURE, pairLayoutOf } from "@/lib/realtime/vote-room/pair-layout";
import { spotName, type GridSpot } from "@/lib/quick-vote/spot";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { QV_OWN_PICTURE_PHONE } from "@/lib/site/workshop-disclosure";
import { PairAnswerForm } from "./pair-answer-form";
import { EdgeArrow, InkPin } from "./marks";
import { PairGridBackdrop, backdropDescription } from "./pair-grid-board";
import { usePairGridPicture } from "./pair-grid-picture";
import { submitError } from "./vote-answer-form";

export interface PairGridAnswerFormProps {
  sheet: PairSheet;
  onSubmit: (draft: PairDraft) => Promise<VoteSubmitResult>;
  /** Why answering is off right now (shown, and the button is disabled). */
  disabledReason?: string | null;
  /** The send button's label. */
  submitLabel?: string;
}

type Picks = Record<string, GridSpot | null>;

const blank = (sheet: PairSheet): Picks => Object.fromEntries(sheet.items.map((x) => [x.id, null]));

/** The picks as the pair round's draft: across is the first answer, up the second. */
export function gridDraft(sheet: PairSheet, picks: Picks): PairDraft {
  const out: PairDraft = {};
  for (const item of sheet.items) {
    const spot = picks[item.id] ?? null;
    out[pairDraftKey(item.id, "first")] = spot ? spot.across : null;
    out[pairDraftKey(item.id, "second")] = spot ? spot.up : null;
  }
  return out;
}

const sameSpot = (a: GridSpot | null, b: GridSpot) =>
  a !== null && a.across === b.across && a.up === b.up;

/** One item's grid: a radio group of P × P cells. */
function SpotGrid({
  labelledBy,
  describedBy,
  layout,
  answers,
  backdrop,
  value,
  onPick,
  error,
}: {
  labelledBy: string;
  describedBy?: string;
  layout: "grid" | "picture";
  answers: readonly string[];
  backdrop: string | null;
  value: GridSpot | null;
  onPick: (spot: GridSpot) => void;
  error?: string;
}) {
  const points = answers.length;
  const errorId = useId();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const key = (s: GridSpot) => `${s.across}:${s.up}`;
  // The tab stop: the picked spot, else the top-left one.
  const stop: GridSpot = value ?? { across: 0, up: points - 1 };

  const move = (from: GridSpot, dAcross: number, dUp: number) => {
    const next = {
      across: Math.min(points - 1, Math.max(0, from.across + dAcross)),
      up: Math.min(points - 1, Math.max(0, from.up + dUp)),
    };
    if (next.across === from.across && next.up === from.up) return;
    refs.current.get(key(next))?.focus();
    onPick(next);
  };

  const onKey = (spot: GridSpot) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const step: Record<string, [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    move(spot, d[0], d[1]);
  };

  const rows = Array.from({ length: points }, (_, r) => points - 1 - r);
  const cols = Array.from({ length: points }, (_, a) => a);
  const describe = [describedBy, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  const cellsArea = { gridColumn: "2 / -1", gridRow: `1 / span ${points}` };

  const cell = (across: number, up: number) => {
    const spot = { across, up };
    const picked = sameSpot(value, spot);
    const tab = stop.across === across && stop.up === up;
    return (
      <button
        key={key(spot)}
        ref={(el) => {
          if (el) refs.current.set(key(spot), el);
          else refs.current.delete(key(spot));
        }}
        type="button"
        role="radio"
        aria-checked={picked}
        aria-label={spotName(layout, answers, spot)}
        tabIndex={tab ? 0 : -1}
        onClick={() => onPick(spot)}
        onKeyDown={onKey(spot)}
        className={cn(
          "relative flex min-h-11 min-w-11 items-center justify-center border transition-colors",
          "focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          layout === "picture"
            ? "border-transparent bg-transparent hover:bg-accent/10"
            : "rounded-md border-border bg-card hover:bg-accent/10",
          picked && "z-10 bg-accent/20 ring-2 ring-accent"
        )}
      >
        {picked && <InkPin />}
      </button>
    );
  };

  return (
    <div className="min-w-0 space-y-1.5">
      {layout === "picture" ? (
        <div
          role="radiogroup"
          aria-labelledby={labelledBy}
          aria-describedby={describe}
          data-scale-invalid={error ? "true" : undefined}
          className="relative grid aspect-square w-full max-w-xs overflow-hidden rounded-md border border-border bg-card"
          style={{
            gridTemplateColumns: `repeat(${points}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${points}, minmax(0, 1fr))`,
          }}
        >
          {backdrop && <PairGridBackdrop backdrop={backdrop} points={points} />}
          {rows.map((up) => cols.map((across) => cell(across, up)))}
        </div>
      ) : (
        <div
          role="radiogroup"
          aria-labelledby={labelledBy}
          aria-describedby={describe}
          data-scale-invalid={error ? "true" : undefined}
          className="relative grid w-fit max-w-full gap-1 [--cell:2.75rem] sm:[--cell:3.25rem]"
          style={{
            gridTemplateColumns: `minmax(2.5rem, 5rem) repeat(${points}, var(--cell))`,
            gridTemplateRows: `repeat(${points}, auto) auto`,
          }}
        >
          {rows.map((up) => (
            <div key={up} className="contents">
              <span
                aria-hidden="true"
                className="self-center break-words pr-3 text-right text-xs leading-tight text-sub"
              >
                {answers[up]}
              </span>
              {cols.map((across) => cell(across, up))}
            </div>
          ))}
          <span aria-hidden="true" />
          {cols.map((across) => (
            <span
              key={across}
              aria-hidden="true"
              className="break-words pt-2.5 text-center text-xs leading-tight text-sub"
            >
              {answers[across]}
            </span>
          ))}
          <EdgeArrow way="up" style={cellsArea} />
          <EdgeArrow way="across" style={cellsArea} />
        </div>
      )}
      {error && (
        <p id={errorId} className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function PairGridAnswerForm({
  sheet,
  onSubmit,
  disabledReason = null,
  submitLabel = "Send answers",
}: PairGridAnswerFormProps) {
  const layout = pairLayoutOf(sheet);
  const kind = layout.kind === "picture" ? "picture" : "grid";
  const backdrop = layout.kind === "picture" ? layout.backdrop : null;
  const ownPicture = usePairGridPicture();
  const [mode, setMode] = useState<"grid" | "questions">("grid");
  const [picks, setPicks] = useState<Picks>(() => blank(sheet));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [focusPending, setFocusPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const switchRef = useRef<HTMLButtonElement>(null);
  const baseId = useId();
  const axesId = `${baseId}-axes`;
  const pictureId = `${baseId}-picture`;
  const errorId = `${baseId}-error`;

  // A new sheet (a new round) starts blank.
  const signature = `${sheet.id}|${sheet.answers.join("|")}|${sheet.items.map((x) => x.id).join("|")}`;
  useEffect(() => {
    setPicks(blank(sheet));
    setErrors({});
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(() => {
    if (!focusPending) return;
    setFocusPending(false);
    focusFirstInvalid(formRef.current);
  }, [focusPending]);

  const ownMissing = backdrop === OWN_PICTURE && !ownPicture;
  const description = backdrop ? backdropDescription(backdrop, !ownMissing) : null;
  const what = kind === "picture" ? "question" : "item";

  const switchMode = (next: "grid" | "questions") => {
    setMode(next);
    setFormError(null);
    // The switch moves with the form: keep focus on it.
    requestAnimationFrame(() => switchRef.current?.focus());
  };

  // A 2×2 or XY plot only: see the note at the top.
  const switcher = kind === "grid" && (
    <Button
      ref={switchRef}
      type="button"
      size="sm"
      variant="ghost"
      onClick={() => switchMode(mode === "grid" ? "questions" : "grid")}
    >
      {mode === "grid" ? "Answer as two questions" : "Answer on the grid"}
    </Button>
  );

  if (mode === "questions" && kind === "grid") {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-sm text-sub">
            Each {what} asks its two questions on their own.
          </p>
          {switcher}
        </div>
        <PairAnswerForm
          sheet={sheet}
          onSubmit={onSubmit}
          disabledReason={disabledReason}
          submitLabel={submitLabel}
        />
      </div>
    );
  }

  const pick = (itemId: string, spot: GridSpot) => {
    setPicks((p) => ({ ...p, [itemId]: spot }));
    setErrors((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setFormError(null);
  };

  const clear = (itemId: string) => setPicks((p) => ({ ...p, [itemId]: null }));

  const send = async () => {
    if (sending || disabledReason) return;
    const nextErrors: Record<string, string> = {};
    let answered = 0;
    for (const item of sheet.items) {
      if (picks[item.id]) answered++;
      else if (item.optional !== true) nextErrors[item.id] = `Tap a spot for this ${what}.`;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError(null);
      setFocusPending(true);
      return;
    }
    if (answered === 0) {
      setFormError(`Answer at least one ${what}.`);
      return;
    }
    setSending(true);
    const result = await onSubmit(gridDraft(sheet, picks));
    setSending(false);
    if (result === "sent") {
      // Nothing of the answers stays in this browser.
      setPicks(blank(sheet));
      setFormError(null);
      return;
    }
    setFormError(
      result === "incomplete"
        ? `Tap a spot for every ${what} that isn't optional.`
        : submitError(result)
    );
  };

  const onFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void send();
  };

  // The cells are buttons: Enter would pick, so make it send instead.
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement;
    if (target.getAttribute("role") === "radio") {
      e.preventDefault();
      void send();
    }
  };

  return (
    // Enter on a cell is a shortcut on top of the visible Send button.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      ref={formRef}
      onSubmit={onFormSubmit}
      onKeyDown={onKeyDown}
      noValidate
      aria-describedby={formError ? errorId : undefined}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-48 space-y-1">
          <p className="text-sm text-text">
            {kind === "picture"
              ? "For each question, tap one spot on the picture."
              : "For each item, tap one spot on its grid."}
          </p>
          {kind === "grid" ? (
            <div id={axesId} className="space-y-0.5 text-xs text-sub">
              <p>
                <span className="font-medium text-text">Across:</span> {sheet.prompts.first}
              </p>
              <p>
                <span className="font-medium text-text">Up:</span> {sheet.prompts.second}
              </p>
            </div>
          ) : (
            <>
              {ownMissing && <p className="text-xs text-sub">{QV_OWN_PICTURE_PHONE}</p>}
              {description && (
                <p id={pictureId} className="sr-only">
                  {description}
                </p>
              )}
            </>
          )}
        </div>
        {switcher}
      </div>

      <ol className="space-y-4">
        {sheet.items.map((item, i) => {
          const titleId = `${baseId}-item-${i}`;
          const spot = picks[item.id] ?? null;
          return (
            <li
              key={item.id}
              className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id={titleId} className="min-w-0 text-sm font-medium text-text">
                  {i + 1}. {item.text}
                  {item.optional === true && (
                    <>
                      {" "}
                      <span className="text-xs text-sub">(optional)</span>
                    </>
                  )}
                </h3>
                {item.optional === true && spot && (
                  <button
                    type="button"
                    onClick={() => clear(item.id)}
                    aria-label={`Clear ${item.text}`}
                    className="min-touch-coarse rounded text-xs text-sub underline-offset-2 hover:text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Clear
                  </button>
                )}
              </div>
              {item.hint && <p className="text-xs text-sub">{item.hint}</p>}
              <SpotGrid
                labelledBy={titleId}
                describedBy={kind === "grid" ? axesId : description ? pictureId : undefined}
                layout={kind}
                answers={sheet.answers}
                backdrop={backdrop}
                value={spot}
                onPick={(s) => pick(item.id, s)}
                error={errors[item.id]}
              />
            </li>
          );
        })}
      </ol>
      {formError && (
        <p id={errorId} className="text-sm text-danger" role="alert">
          {formError}
        </p>
      )}
      {disabledReason && !formError && <p className="text-sm text-sub">{disabledReason}</p>}
      <Button
        type="submit"
        variant="toolkit"
        className="gap-1.5"
        disabled={sending || Boolean(disabledReason)}
      >
        <Send className="h-4 w-4" aria-hidden="true" />
        {sending ? "Sending…" : submitLabel}
      </Button>
    </form>
  );
}
