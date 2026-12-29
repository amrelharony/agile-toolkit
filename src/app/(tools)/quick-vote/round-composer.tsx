"use client";

/**
 * Set up the round: the question, and whatever the format lets you change
 * (your own options or labels, a range, the backlog item, the feelings
 * step). Every change is saved to the tool's store as it is typed, so a
 * reload or Amr's `start_round` picks it up; a live room's next round asks
 * whatever is here then.
 *
 * Each field says what's wrong once it has been left, and Run it says what
 * is still missing; a blank is never defaulted. "Suggest
 * options" asks Amr's AI, or answers without it, and nothing is added until
 * the host adds it (with Undo).
 *
 * A 2×2 and XY plot sets its two questions (one tap for a ready-made pair),
 * the answers on each scale and the items to place, which "Use the
 * backlog" and "Use the retro board" fill (with Undo); "Suggest options"
 * isn't offered, as it suggests answers, not items. A pin on a picture
 * sets its questions and its picture: one of our drawings, or the host's
 * own, which stays on this screen (never stored or sent) and is asked for
 * again after a reload. The picture preview loads only for this format.
 */

import { useId, useRef, useState, type ChangeEvent } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { ListPlus, RotateCcw } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { choiceArt, scaleArt } from "@/components/collab/vote-room/answer-art";
import { InkArt } from "@/components/ink/ink-art";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Field, type FieldControlProps } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup } from "@/components/ui/toggle-group";
import type { AiSource } from "@/lib/ai/task-types";
import {
  SUGGEST_OPTIONS_MAX,
  isBlankOptions,
  suggestOptionsTask,
} from "@/lib/ai/tasks/_example.lite";
import { PAIR_ART, PICTURE_ART } from "@/lib/ink/drawings/options/quick-vote";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import {
  XY_AXES,
  feelingsQuestion,
  xyAxesOf,
  type QuickVotePreset,
} from "@/lib/quick-vote/presets";
import {
  AXIS_MAX,
  ITEMS_TEXT_MAX,
  ITEM_MAX,
  LABEL_MAX,
  LIST_TEXT_MAX,
  OPTION_MAX,
  QUESTION_MAX,
  UNIT_MAX,
  axesErrorOn,
  draftItems,
  draftOptions,
  draftPoints,
  parseLines,
  type DraftField,
  type RoundDraft,
} from "@/lib/quick-vote/draft";
import {
  OWN_BACKDROP,
  PIN_BACKDROP_IDS,
  backdropName,
  type PinBackdrop,
} from "@/lib/quick-vote/backdrop-ids";
import { QV_OWN_PICTURE_AGAIN, QV_OWN_PICTURE_NOTE } from "@/lib/site/workshop-disclosure";
import { cn } from "@/lib/utils";
import { FeelingsWheel, feelingNote } from "./feelings-wheel";
import type { ComposerSources } from "./model";

/** The picture with its grid: loads only once a pin round is set up. */
const PairGridBoard = dynamic(
  part(() => import("@/components/collab/vote-room/pair-grid-board").then((m) => m.PairGridBoard)),
  { ssr: false, loading: () => null }
);

/** The host's own picture: kept on this screen only, for the round's life. */
export interface OwnPicture {
  url: string;
  name: string;
}

/** The files a picture may be: what every browser shows. */
export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
/** The largest picture taken, in bytes (10 MB). */
export const PICTURE_MAX_BYTES = 10 * 1024 * 1024;

/** Why a picked file can't be the round's picture, or null when it can. */
export function pictureProblem(file: { type: string; size: number }): string | null {
  if (!(PICTURE_TYPES as readonly string[]).includes(file.type)) {
    return "Pick a PNG, JPEG, WebP or GIF picture.";
  }
  if (file.size > PICTURE_MAX_BYTES) return "That picture is over 10 MB: pick a smaller one.";
  return null;
}

/** The pictures the form offers: our drawings, then the host's own. */
const PICTURE_CHOICES: readonly PinBackdrop[] = [...PIN_BACKDROP_IDS, OWN_BACKDROP];

export interface RoundComposerProps {
  draft: RoundDraft;
  preset: QuickVotePreset;
  errors: Partial<Record<DraftField, string>>;
  onChange: (patch: Partial<RoundDraft>) => void;
  /** Add options to the list (Amr's suggestions), with Undo. */
  onAddOptions: (options: string[]) => void;
  /** Replace the list with one from the backlog or the retro, with Undo. */
  onUseList: (options: string[], from: string) => void;
  /** 2×2 and XY plot: replace the items with a list from the backlog or the retro, with Undo. */
  onUseItems?: (items: string[], from: string) => void;
  /** 2×2 and XY plot: set both questions to a ready-made pair (by id). */
  onSetAxes?: (axesId: string) => void;
  /** Pin on a picture: the host's own picture, if picked. */
  ownPicture?: OwnPicture | null;
  /** Pin on a picture: a file the host picked, already checked. */
  onPickPicture?: (file: File) => void;
  /** Back to the format's own question and answers. */
  onStartOver: () => void;
  sources: ComposerSources;
  readOnly?: boolean;
}

const MODES = [
  { value: "single" as const, label: "One pick each" },
  { value: "multi" as const, label: "Several picks" },
];

const DECIMALS = [
  { value: 0 as const, label: "Whole numbers" },
  { value: 1 as const, label: "1 decimal" },
  { value: 2 as const, label: "2 decimals" },
];

const NUMBER_CLASS = "w-28";

/** Lines longer than a round can carry are cut: the hint says so, or "" when none is. */
export function cutNote(text: string, max: number): string {
  const n = parseLines(text, Infinity).filter((line) => Array.from(line).length > max).length;
  if (n === 0) return "";
  return n === 1
    ? ` One line is over ${max} characters: it is cut there.`
    : ` ${n} lines are over ${max} characters: they are cut there.`;
}

const NO_IDEAS =
  "Without AI, only a yes-or-no or a how-sure question gets options. Type yours, one per line.";

export function RoundComposer({
  draft,
  preset,
  errors,
  onChange,
  onAddOptions,
  onUseList,
  onUseItems,
  onSetAxes,
  ownPicture = null,
  onPickPicture,
  onStartOver,
  sources,
  readOnly = false,
}: RoundComposerProps) {
  const [touched, setTouched] = useState<ReadonlySet<DraftField>>(() => new Set());
  const [suggested, setSuggested] = useState<{ items: string[]; source: AiSource } | null>(null);
  const announce = useAnnounce();
  /**
   * Without AI, a question the rules can't read gets no options, and a line
   * says so: the question it was for, so the line goes when the question
   * changes.
   */
  const [noIdeasFor, setNoIdeasFor] = useState<string | null>(null);
  /** Around the suggest buttons: where focus goes back to when the list is dismissed. */
  const askRef = useRef<HTMLDivElement>(null);
  const itemSelectId = useId();
  const axesErrorId = useId();
  const touch = (f: DraftField) => () =>
    setTouched((prev) => (prev.has(f) ? prev : new Set(prev).add(f)));
  const shown = (f: DraftField) => (touched.has(f) ? errors[f] : undefined);

  const options = draftOptions(draft, preset);
  const optionsMax =
    preset.kind === "rank" ? VOTE_LIMITS.maxRankOptions : VOTE_LIMITS.maxChoiceOptions;
  const answers =
    preset.kind === "scale"
      ? draftPoints(draft, preset).map((p) => p.label)
      : preset.kind === "pair"
        ? []
        : options.map((o) => o.text);
  const answerArt =
    preset.kind === "scale"
      ? scaleArt(`qv:${preset.id}`, { id: "qv:scale", points: draftPoints(draft, preset) })
      : preset.kind === "choice"
        ? choiceArt({ id: `qv:${preset.id}`, options })
        : null;
  const question = draft.question.trim();
  const itemsMax = preset.grid?.maxItems ?? 0;
  const items = preset.grid ? draftItems(draft) : [];
  const axes = preset.editable === "axes" ? xyAxesOf(draft.acrossText, draft.upText) : undefined;
  // The two questions share one check: its message goes under the box it's
  // about, or, when it's about both, once under the pair with both marked.
  const axesError = shown("axes");
  const axesOn = axesError ? axesErrorOn(draft) : null;
  const axisProps = (props: FieldControlProps): FieldControlProps =>
    axesOn === "both"
      ? {
          ...props,
          "aria-invalid": true,
          "aria-describedby": [props["aria-describedby"], axesErrorId].filter(Boolean).join(" "),
        }
      : props;
  const [pictureError, setPictureError] = useState<string | null>(null);

  const readPicture = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Let the same file be picked again later.
    e.target.value = "";
    if (!file) return;
    const problem = pictureProblem(file);
    setPictureError(problem);
    if (!problem) onPickPicture?.(file);
  };

  const feelings = preset.editable === "feelings";
  const peopleAnswer = preset.editable !== "options" &&
    preset.editable !== "labels" &&
    answers.length > 0 && (
      <div>
        <p className="text-sm text-text">People answer</p>
        <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="Answers">
          {answers.map((a, i) => (
            <li
              key={a}
              // A feeling's face is on the wheel beside them: here, its colour.
              style={feelings ? feelingNote(draft.feelingsCore ?? null, i) : undefined}
              className={cn(
                "inline-flex min-h-7 items-center gap-1.5 px-2 py-1 text-xs text-text",
                feelings ? "ink-note" : "rounded-md border border-border bg-surface-deep"
              )}
            >
              {answerArt && !feelings && (
                <InkArt drawing={answerArt[i]} still className="-ml-0.5 h-9 w-9 shrink-0" />
              )}
              {a}
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <div className="space-y-4">
      <Field label="Question" error={shown("question")} required>
        {(props) => (
          <Input
            {...props}
            value={draft.question}
            maxLength={QUESTION_MAX}
            disabled={readOnly}
            onChange={(e) => onChange({ question: e.target.value })}
            onBlur={touch("question")}
          />
        )}
      </Field>

      {preset.editable === "options" && (
        <div className="space-y-3">
          <Field
            label="Options, one per line"
            hint={`${options.length} of ${optionsMax} at most. Paste a list: bullets and numbers are dropped.${cutNote(draft.optionsText, OPTION_MAX)}`}
            error={shown("options")}
            required
          >
            {(props) => (
              <Textarea
                {...props}
                rows={5}
                value={draft.optionsText}
                maxLength={LIST_TEXT_MAX}
                disabled={readOnly}
                onChange={(e) => onChange({ optionsText: e.target.value })}
                onBlur={touch("options")}
              />
            )}
          </Field>
          <div ref={askRef} className="flex flex-wrap items-start gap-2">
            <AiButton
              task={suggestOptionsTask}
              input={() => ({ question })}
              label="Suggest options"
              fallbackLabel="Suggest options"
              variant="outline"
              disabledReason={
                readOnly
                  ? "Clear the example first."
                  : question.length < 3
                    ? "Type the question first, then ask for options."
                    : null
              }
              onResult={(data, meta) => {
                // Blanks to fill in ("First option") aren't options to add.
                const blank = meta.source === "fallback" && isBlankOptions(data.options);
                setNoIdeasFor(blank ? question : null);
                setSuggested(blank ? null : { items: data.options, source: meta.source });
                if (blank) announce(NO_IDEAS);
              }}
            />
            {sources.backlog.length >= 2 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={readOnly}
                onClick={() => onUseList(sources.backlog.slice(0, optionsMax), "the backlog")}
              >
                <ListPlus aria-hidden="true" />
                Use the backlog
              </Button>
            )}
            {sources.retro.length >= 2 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={readOnly}
                onClick={() => onUseList(sources.retro.slice(0, optionsMax), "the retro board")}
              >
                <ListPlus aria-hidden="true" />
                Use the retro board
              </Button>
            )}
          </div>
          {noIdeasFor === question && (
            <p role="status" className="text-xs text-sub">
              {NO_IDEAS}
            </p>
          )}
          {suggested && (
            <AiSuggestions
              items={suggested.items.slice(0, SUGGEST_OPTIONS_MAX)}
              source={suggested.source}
              title="Suggested options"
              onAccept={(text) => onAddOptions([text])}
              onAcceptAll={(list) => onAddOptions(list)}
              onDismiss={() => setSuggested(null)}
              returnFocus={() =>
                askRef.current?.querySelector<HTMLElement>('[data-testid="ai-button"]')
              }
            />
          )}
        </div>
      )}

      {preset.editable === "axes" && (
        <div className="space-y-3">
          <ToggleGroup
            label="Ready-made questions"
            options={XY_AXES.map((a) => ({ value: a.id, label: a.name, art: PAIR_ART[a.id] }))}
            className="[&>button]:w-[6.5rem] sm:[&>button]:w-[8.25rem]"
            value={axes?.id ?? null}
            onValueChange={(id) => {
              if (!readOnly) onSetAxes?.(id);
            }}
          />
          <Field
            label="Across: the first question"
            error={axesOn === "across" ? axesError : undefined}
            required
          >
            {(props) => (
              <Input
                {...axisProps(props)}
                value={draft.acrossText}
                maxLength={AXIS_MAX}
                disabled={readOnly}
                onChange={(e) => onChange({ acrossText: e.target.value })}
                onBlur={touch("axes")}
              />
            )}
          </Field>
          <Field
            label="Up: the second question"
            error={axesOn === "up" ? axesError : undefined}
            required
          >
            {(props) => (
              <Input
                {...axisProps(props)}
                value={draft.upText}
                maxLength={AXIS_MAX}
                disabled={readOnly}
                onChange={(e) => onChange({ upText: e.target.value })}
                onBlur={touch("axes")}
              />
            )}
          </Field>
          {axesOn === "both" && (
            <p id={axesErrorId} className="text-xs text-danger" role="alert">
              {axesError}
            </p>
          )}
          <Field
            label="Answers on each scale, lowest first, one per line"
            hint={`${VOTE_LIMITS.minPairPoints} to ${VOTE_LIMITS.maxPairPoints}. Two make a 2×2.${cutNote(draft.pointsText, LABEL_MAX)}`}
            error={shown("points")}
            required
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                value={draft.pointsText}
                maxLength={LIST_TEXT_MAX}
                disabled={readOnly}
                onChange={(e) => onChange({ pointsText: e.target.value })}
                onBlur={touch("points")}
              />
            )}
          </Field>
          <Field
            label="Items to place, one per line"
            hint={`${items.length} of ${itemsMax} at most. Paste a list: bullets and numbers are dropped.${cutNote(draft.itemsText, ITEM_MAX)}`}
            error={shown("items")}
            required
          >
            {(props) => (
              <Textarea
                {...props}
                rows={5}
                value={draft.itemsText}
                maxLength={ITEMS_TEXT_MAX}
                disabled={readOnly}
                onChange={(e) => onChange({ itemsText: e.target.value })}
                onBlur={touch("items")}
              />
            )}
          </Field>
          {(sources.backlog.length >= 1 || sources.retro.length >= 1) && (
            <div className="flex flex-wrap items-start gap-2">
              {sources.backlog.length >= 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={readOnly}
                  onClick={() => onUseItems?.(sources.backlog.slice(0, itemsMax), "the backlog")}
                >
                  <ListPlus aria-hidden="true" />
                  Use the backlog
                </Button>
              )}
              {sources.retro.length >= 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={readOnly}
                  onClick={() => onUseItems?.(sources.retro.slice(0, itemsMax), "the retro board")}
                >
                  <ListPlus aria-hidden="true" />
                  Use the retro board
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {preset.editable === "picture" && (
        <div className="space-y-3">
          <Field
            label="Questions to pin, one per line"
            hint={`1 to ${itemsMax}. Everyone taps one spot on the picture for each.${cutNote(draft.itemsText, ITEM_MAX)}`}
            error={shown("items")}
            required
          >
            {(props) => (
              <Textarea
                {...props}
                rows={3}
                value={draft.itemsText}
                maxLength={ITEMS_TEXT_MAX}
                disabled={readOnly}
                onChange={(e) => onChange({ itemsText: e.target.value })}
                onBlur={touch("items")}
              />
            )}
          </Field>
          <ToggleGroup<PinBackdrop>
            label="Picture"
            options={PICTURE_CHOICES.map((id) => ({
              value: id,
              label: backdropName(id) ?? id,
              art: PICTURE_ART[id],
            }))}
            value={draft.backdrop || null}
            onValueChange={(backdrop) => {
              if (!readOnly) onChange({ backdrop });
            }}
          />
          {draft.backdrop === OWN_BACKDROP && (
            <div className="space-y-1.5">
              <Field
                label="Your picture"
                hint={
                  ownPicture
                    ? `${ownPicture.name}. PNG, JPEG, WebP or GIF, up to 10 MB.`
                    : "PNG, JPEG, WebP or GIF, up to 10 MB."
                }
                error={pictureError ?? undefined}
              >
                {(props) => (
                  <Input
                    {...props}
                    type="file"
                    accept={PICTURE_TYPES.join(",")}
                    disabled={readOnly}
                    onChange={readPicture}
                    className="max-w-full"
                  />
                )}
              </Field>
              <p className="text-xs text-sub">{QV_OWN_PICTURE_NOTE}</p>
              {!ownPicture && <p className="text-xs text-sub">{QV_OWN_PICTURE_AGAIN}</p>}
            </div>
          )}
          {draft.backdrop && (draft.backdrop !== OWN_BACKDROP || ownPicture) && (
            <PairGridBoard backdrop={draft.backdrop} pictureUrl={ownPicture?.url ?? null} />
          )}
        </div>
      )}

      {preset.id === "poll" && (
        <div className="space-y-3">
          <ToggleGroup
            label="How people answer"
            options={MODES}
            value={draft.mode === "multi" ? "multi" : "single"}
            onValueChange={(mode) =>
              onChange({ mode, limit: mode === "multi" && !draft.limit.trim() ? "2" : draft.limit })
            }
          />
          {draft.mode === "multi" && (
            <Field label="Most picks each" error={shown("limit")} required>
              {(props) => (
                <Input
                  {...props}
                  className={NUMBER_CLASS}
                  inputMode="numeric"
                  value={draft.limit}
                  disabled={readOnly}
                  onChange={(e) => onChange({ limit: e.target.value })}
                  onBlur={touch("limit")}
                />
              )}
            </Field>
          )}
        </div>
      )}

      {preset.id === "dots" && (
        <Field
          label="Dots each"
          hint={`1 to ${VOTE_LIMITS.maxDots}. People may put several on one option.`}
          error={shown("limit")}
          required
        >
          {(props) => (
            <Input
              {...props}
              className={NUMBER_CLASS}
              inputMode="numeric"
              value={draft.limit}
              disabled={readOnly}
              onChange={(e) => onChange({ limit: e.target.value })}
              onBlur={touch("limit")}
            />
          )}
        </Field>
      )}

      {preset.editable === "labels" && (
        <Field
          label="Answers, lowest first, one per line"
          hint={`${VOTE_LIMITS.minPoints} to ${VOTE_LIMITS.maxPoints} answers.${cutNote(draft.labelsText, LABEL_MAX)}`}
          error={shown("labels")}
          required
        >
          {(props) => (
            <Textarea
              {...props}
              rows={4}
              value={draft.labelsText}
              maxLength={LIST_TEXT_MAX}
              disabled={readOnly}
              onChange={(e) => onChange({ labelsText: e.target.value })}
              onBlur={touch("labels")}
            />
          )}
        </Field>
      )}

      {preset.editable === "range" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <Field label="Lowest answer" error={shown("min")} required>
              {(props) => (
                <Input
                  {...props}
                  className={NUMBER_CLASS}
                  inputMode="decimal"
                  value={draft.min}
                  disabled={readOnly}
                  onChange={(e) => onChange({ min: e.target.value })}
                  onBlur={touch("min")}
                />
              )}
            </Field>
            <Field label="Highest answer" error={shown("max")} required>
              {(props) => (
                <Input
                  {...props}
                  className={NUMBER_CLASS}
                  inputMode="decimal"
                  value={draft.max}
                  disabled={readOnly}
                  onChange={(e) => onChange({ max: e.target.value })}
                  onBlur={touch("max")}
                />
              )}
            </Field>
            <Field label="Unit" hint="Optional: %, days, €" error={shown("unit")}>
              {(props) => (
                <Input
                  {...props}
                  className={NUMBER_CLASS}
                  value={draft.unit}
                  maxLength={UNIT_MAX + 4}
                  disabled={readOnly}
                  onChange={(e) => onChange({ unit: e.target.value })}
                  onBlur={touch("unit")}
                />
              )}
            </Field>
          </div>
          <ToggleGroup
            label="Decimal places"
            options={DECIMALS}
            value={draft.decimals}
            onValueChange={(decimals) => onChange({ decimals })}
          />
        </div>
      )}

      {preset.editable === "item" && (
        <div className="space-y-1.5">
          <label htmlFor={itemSelectId} className="text-sm text-text">
            Backlog item
          </label>
          {sources.items.length > 0 ? (
            <select
              id={itemSelectId}
              value={draft.backlogItemId ?? ""}
              disabled={readOnly}
              onChange={(e) => {
                const id = e.target.value || null;
                const item = sources.items.find((x) => x.id === id);
                onChange({
                  backlogItemId: id,
                  ...(item
                    ? {
                        question:
                          `How much value does “${item.name}” bring, compared with the others?`.slice(
                            0,
                            QUESTION_MAX
                          ),
                      }
                    : {}),
                });
              }}
              className="flex h-11 w-full rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 pointer-fine:md:h-9 pointer-fine:md:text-sm"
            >
              <option value="">No item: just vote</option>
              {sources.items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          ) : null}
          <p className="text-xs text-sub">
            {sources.items.length > 0
              ? "After the round, you can save the agreed value to the item, with Undo."
              : "No backlog items yet. "}
            {sources.items.length === 0 && (
              <Link href="/prioritizer" className="text-accent underline-offset-2 hover:underline">
                Add some in the Backlog Prioritizer
              </Link>
            )}
          </p>
        </div>
      )}

      {feelings ? (
        <div className="space-y-4 sm:flex sm:items-center sm:gap-8 sm:space-y-0">
          <FeelingsWheel
            label="Which step"
            value={draft.feelingsCore ?? ""}
            onValueChange={(core) =>
              onChange({ feelingsCore: core || null, question: feelingsQuestion(core || null) })
            }
          />
          {peopleAnswer}
        </div>
      ) : (
        peopleAnswer
      )}

      {preset.editable === "range" && (
        <p className="text-xs text-sub">
          People type one number in the range. After the round, add the real answer to the saved
          result to see how close the guesses were.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="gap-1.5"
          disabled={readOnly}
          onClick={() => {
            setTouched(new Set());
            setSuggested(null);
            onStartOver();
          }}
        >
          <RotateCcw aria-hidden="true" />
          Start over
        </Button>
        <p className="text-xs text-sub">{preset.tip}</p>
      </div>
    </div>
  );
}

/**
 * The lines a pasted list adds to `current`: new ones only, within the cap
 * of `max` lines, each cut at `lineMax` characters (an option's 120 by
 * default; a 2×2's items take `ITEM_MAX`).
 */
export function addToList(
  current: string,
  add: readonly string[],
  max: number,
  lineMax: number = OPTION_MAX
): string {
  const lines = parseLines(current, lineMax);
  const seen = new Set(lines.map((l) => l.toLowerCase()));
  for (const raw of add) {
    const t = parseLines(raw, lineMax)[0];
    if (!t || seen.has(t.toLowerCase()) || lines.length >= max) continue;
    seen.add(t.toLowerCase());
    lines.push(t);
  }
  return lines.join("\n");
}

/**
 * A list box after Undo of the change that turned `before` into `after`.
 * Still as the change left it: `before`, exactly. Edited since: only what the
 * change did is taken back. The lines it added go, the lines it replaced come
 * back, and lines added or typed after it stay as they are.
 */
export function undoListChange(
  current: string,
  before: string,
  after: string,
  lineMax: number = OPTION_MAX
): string {
  if (current === after) return before;
  const keys = (text: string) => new Set(parseLines(text, lineMax).map((l) => l.toLowerCase()));
  const had = keys(before);
  const has = keys(after);
  const kept = current.split(/\r?\n/).filter((raw) => {
    const key = parseLines(raw, lineMax)[0]?.toLowerCase();
    return key === undefined || had.has(key) || !has.has(key);
  });
  const now = keys(kept.join("\n"));
  const back = parseLines(before, lineMax).filter((l) => {
    const key = l.toLowerCase();
    return !has.has(key) && !now.has(key);
  });
  return [...back, ...kept].join("\n");
}
