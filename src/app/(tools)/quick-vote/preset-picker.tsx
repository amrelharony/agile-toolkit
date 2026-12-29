"use client";

/**
 * Pick a format: one tap sets up a round of it (the built-in formats, then
 * the host's own). Each is a toggle button (aria-pressed), so a screen
 * reader hears which one is set up; a saved format can be deleted with Undo.
 * Each shows what it is voted with (a hand, a dial, sticky dots).
 */

import type { RefObject } from "react";
import { Check, Trash2 } from "lucide-react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { Button } from "@/components/ui/button";
import { FORMAT_ART } from "@/lib/ink/drawings/options/quick-vote";
import { cn } from "@/lib/utils";
import { QUICK_VOTE_PRESETS, type QuickVotePreset } from "@/lib/quick-vote/presets";
import type { CustomPreset } from "@/lib/quick-vote/state";

/** Each saved format's delete button: focus moves to the next one when a format goes. */
export const DELETE_FORMAT_SELECTOR = 'button[aria-label^="Delete the format"]';

const KIND_WORD: Record<QuickVotePreset["kind"], string> = {
  scale: "Scale",
  choice: "Choice",
  rank: "Ranking",
  number: "Number",
  pair: "Grid",
};

/** A format's button. */
const TILE = "h-auto min-w-0 whitespace-normal text-left md-fine:h-auto";

export function PresetPicker({
  presetId,
  customId,
  customPresets,
  onPick,
  onPickCustom,
  onDeleteCustom,
  readOnly = false,
  gridRef,
  formatsRef,
}: {
  presetId: string | null;
  customId: string | null;
  customPresets: readonly CustomPreset[];
  onPick: (preset: QuickVotePreset) => void;
  onPickCustom: (preset: CustomPreset) => void;
  onDeleteCustom: (preset: CustomPreset) => void;
  readOnly?: boolean;
  /** The built-in formats' grid and the saved formats' list, for focus after a delete. */
  gridRef?: RefObject<HTMLDivElement>;
  formatsRef?: RefObject<HTMLUListElement>;
}) {
  return (
    // By its own width: with the menu open the page is narrow in a wide window.
    <div className="space-y-4 @container">
      <div
        ref={gridRef}
        role="group"
        aria-label="Formats"
        className="grid grid-cols-2 gap-2 @xl:grid-cols-3 @4xl:grid-cols-4"
      >
        {QUICK_VOTE_PRESETS.map((p) => {
          const on = customId === null && presetId === p.id;
          return (
            <Button
              key={p.id}
              type="button"
              variant={on ? "toolkit" : "outline"}
              aria-pressed={on}
              onClick={() => onPick(p)}
              className={cn(
                TILE,
                // Two tiles across a phone leave no room beside the picture for a long name.
                "grid grid-cols-1 content-start items-center justify-start justify-items-start gap-x-2.5 gap-y-1 px-3 py-2.5 @xl:grid-cols-[auto_minmax(0,1fr)]",
                on && "ring-1 ring-accent"
              )}
            >
              {/* Its tick marks the one set up: a hovered card looks like it otherwise. */}
              <ChoicePicture
                drawing={FORMAT_ART[p.id]}
                chosen={on}
                className="h-10 w-10 @xl:h-11 @xl:w-11"
              />
              <span className="text-sm font-semibold leading-tight [overflow-wrap:anywhere]">
                {p.name}
              </span>
              <span className="text-xs font-normal text-sub @xl:col-span-2">{p.blurb}</span>
            </Button>
          );
        })}
      </div>
      {customPresets.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-text">Your formats</h3>
          <ul ref={formatsRef} className="space-y-2">
            {customPresets.map((p) => {
              const on = customId === p.id;
              const base = QUICK_VOTE_PRESETS.find((x) => x.id === p.draft.presetId);
              return (
                <li key={p.id} className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant={on ? "toolkit" : "outline"}
                    aria-pressed={on}
                    onClick={() => onPickCustom(p)}
                    className={cn(TILE, "flex-1 justify-start gap-2.5 px-3")}
                  >
                    {base ? (
                      <ChoicePicture
                        drawing={FORMAT_ART[base.id]}
                        chosen={on}
                        className="h-9 w-9"
                      />
                    ) : (
                      on && (
                        <span className="h-4 w-4 shrink-0">
                          <Check aria-hidden="true" />
                        </span>
                      )
                    )}
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-semibold [overflow-wrap:anywhere]">
                        {p.name}
                      </span>
                      <span className="text-xs font-normal text-sub [overflow-wrap:anywhere]">
                        {base ? `${base.name} · ${KIND_WORD[base.kind]}` : "Quick Vote"}
                        {p.draft.question.trim() ? `: ${p.draft.question.trim()}` : ""}
                      </span>
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="danger-ghost"
                    size="icon"
                    disabled={readOnly}
                    aria-label={`Delete the format “${p.name}”`}
                    onClick={() => onDeleteCustom(p)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
