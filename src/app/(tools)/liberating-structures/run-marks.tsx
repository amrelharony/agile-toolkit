"use client";

/**
 * A workshop run line's marks (P3.8 a2), under its words: votes as a number
 * box (0–999; "Score" for 25/10), a strength from 1 to 5, How-Now-Wow's
 * colour as three buttons (with the room's counts once a vote saved them),
 * and the Lightning Decision Jam's effort and impact, 1 to 5. Each control
 * names its line, so repeated rows read apart.
 */

import { useId, useState, type ReactNode } from "react";
import { BlurInput } from "@/components/shared/blur-fields";
import { ScalePicker, type ScaleStep } from "@/components/shared/scale-picker";
import { Button } from "@/components/ui/button";
import { hasMark, type LsCaptureSectionDef } from "@/lib/liberating-structures/capture";
import {
  COLOUR_LABEL,
  RUN_VOTES_MAX,
  marksText,
  shortText,
  type RunMarkPatch,
} from "@/lib/liberating-structures/runs";
import {
  WORKSHOP_COLOURS,
  type WorkshopColour,
  type WorkshopRunItem,
} from "@/lib/stores/workspace-types";

const STRENGTH: readonly ScaleStep[] = [
  { value: 1, meaning: "Weak" },
  { value: 2, meaning: "Fairly weak" },
  { value: 3, meaning: "Middling" },
  { value: 4, meaning: "Strong" },
  { value: 5, meaning: "Very strong" },
];
const EFFORT: readonly ScaleStep[] = [
  { value: 1, meaning: "Very little effort" },
  { value: 2, meaning: "Little effort" },
  { value: 3, meaning: "Some effort" },
  { value: 4, meaning: "A lot of effort" },
  { value: 5, meaning: "A huge effort" },
];
const IMPACT: readonly ScaleStep[] = [
  { value: 1, meaning: "Hardly any difference" },
  { value: 2, meaning: "A small difference" },
  { value: 3, meaning: "Some difference" },
  { value: 4, meaning: "A big difference" },
  { value: 5, meaning: "A huge difference" },
];

/** What each colour means, under its button. */
export const COLOUR_MEANING: Record<WorkshopColour, string> = {
  now: "Familiar and easy to do",
  how: "Bold, but out of reach for now",
  wow: "Bold and doable",
};

/** A typed vote count as a whole number from 0 to 999; null for an empty box; undefined when it isn't one. */
export function readVotes(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return n <= RUN_VOTES_MAX ? n : undefined;
}

/** Said under a Votes (or Score) box when what was typed isn't a count it keeps. */
export const votesRefused = (label: string, typed: string): string =>
  `${label}: a whole number from 0 to ${RUN_VOTES_MAX}. “${shortText(typed, 12)}” wasn't saved.`;

export function RunMarks({
  def,
  item,
  disabled,
  onMark,
}: {
  def: LsCaptureSectionDef;
  item: WorkshopRunItem;
  disabled: boolean;
  onMark: (patch: Omit<RunMarkPatch, "itemId">) => void;
}) {
  const votesId = useId();
  const colourId = useId();
  /** A typed count the box refused, said under it until a count is saved. */
  const [refused, setRefused] = useState<string | null>(null);
  /** Bumped to put the box back to the saved count after a refusal. */
  const [votesKey, setVotesKey] = useState(0);
  const words = shortText(item.text, 60) || "this line";
  if (disabled) {
    // A done run: the marks as words, until it is opened again.
    const text = marksText(def, item);
    return text ? <p className="text-xs text-sub">{text}</p> : null;
  }
  const parts: ReactNode[] = [];
  if (hasMark(def, "votes")) {
    const label = def.votesLabel ?? "Votes";
    parts.push(
      <div key="votes" className="flex min-w-0 flex-wrap items-center gap-2">
        <label htmlFor={votesId} className="text-xs text-sub">
          {label}
        </label>
        <BlurInput
          key={votesKey}
          id={votesId}
          type="number"
          inputMode="numeric"
          min={0}
          max={RUN_VOTES_MAX}
          step={1}
          value={item.votes === undefined ? "" : String(item.votes)}
          aria-label={`${label} for “${words}”`}
          aria-describedby={refused !== null ? `${votesId}-refused` : undefined}
          className="w-24"
          onCommit={(text) => {
            const votes = readVotes(text);
            if (votes === undefined) {
              // Not a count it keeps: say so, and show the saved count again.
              setRefused(text.trim());
              setVotesKey((k) => k + 1);
              return;
            }
            setRefused(null);
            onMark({ votes });
          }}
        />
        {refused !== null && (
          <p id={`${votesId}-refused`} role="alert" className="basis-full text-xs text-danger">
            {votesRefused(label, refused)}
          </p>
        )}
      </div>
    );
  }
  if (hasMark(def, "strength")) {
    parts.push(
      <ScalePicker
        key="strength"
        label="Strength"
        groupLabel={`Strength of “${words}”`}
        steps={STRENGTH}
        value={item.strength ?? null}
        onValueChange={(v) => onMark({ strength: v })}
        onClear={() => onMark({ strength: null })}
        size="sm"
      />
    );
  }
  if (hasMark(def, "colour")) {
    parts.push(
      <fieldset key="colour" className="min-w-0 space-y-1">
        <legend className="text-xs text-sub">
          <span className="sr-only">{`Colour of “${words}”`}</span>
          <span aria-hidden="true">Colour</span>
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {WORKSHOP_COLOURS.map((c) => (
            <Button
              key={c}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={item.colour === c}
              title={COLOUR_MEANING[c]}
              // The colour first, as it shows, then the line: every row's buttons read apart.
              aria-label={`${COLOUR_LABEL[c]} for “${words}”`}
              aria-describedby={`${colourId}-${c}`}
              className="min-touch-coarse aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:font-semibold aria-pressed:text-accent"
              onClick={() => onMark({ colour: item.colour === c ? null : c })}
            >
              {COLOUR_LABEL[c]}
            </Button>
          ))}
        </div>
        {WORKSHOP_COLOURS.map((c) => (
          // What each colour means, for a screen reader (the title shows it on hover).
          <span key={c} id={`${colourId}-${c}`} hidden>
            {COLOUR_MEANING[c]}
          </span>
        ))}
        {item.colourVotes && (
          <p className="text-xs text-sub">
            Room vote: Now {item.colourVotes[0]} · How {item.colourVotes[1]} · Wow{" "}
            {item.colourVotes[2]}
          </p>
        )}
      </fieldset>
    );
  }
  if (hasMark(def, "effort-impact")) {
    parts.push(
      <div key="ei" className="grid min-w-0 gap-2 sm:grid-cols-2">
        <ScalePicker
          label="Effort"
          groupLabel={`Effort for “${words}”`}
          steps={EFFORT}
          value={item.effort ?? null}
          onValueChange={(v) => onMark({ effort: v })}
          onClear={() => onMark({ effort: null })}
          size="sm"
          className="min-w-0"
        />
        <ScalePicker
          label="Impact"
          groupLabel={`Impact of “${words}”`}
          steps={IMPACT}
          value={item.impact ?? null}
          onValueChange={(v) => onMark({ impact: v })}
          onClear={() => onMark({ impact: null })}
          size="sm"
          className="min-w-0"
        />
      </div>
    );
  }
  return parts.length > 0 ? <div className="space-y-2">{parts}</div> : null;
}
