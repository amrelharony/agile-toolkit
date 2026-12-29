"use client";

/**
 * A Johari window's results for one person and one word set: by default
 * the words the team picked for them, with "3 of 5 people" on each; then
 * "Show {name}'s window" (a toggle, not saved, with W7 beside it) opens the
 * four panes, computed from the picks, never arranged by hand, in a drawn
 * window (`window-frame.tsx`). Each pane has a heading, so the picture is
 * never the only cue; they sit 2 × 2 from `sm` and stack on a phone. Focus
 * moves to the window's heading when it opens. The person's own words show
 * only in the window.
 */

import { forwardRef, useEffect, useId, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { Meter } from "@/components/ink/meter";
import { Tally } from "@/components/ink/tally";
import { Button } from "@/components/ui/button";
import {
  JOHARI_PANES,
  JOHARI_PANE_NAMES,
  johariPanes,
  teamWords,
  type JohariPane,
} from "@/lib/know-each-other/johari";
import { KNOW_JOHARI_WINDOW_NOTE } from "@/lib/site/know-disclosure";
import type { KnowWindow } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { shortDay } from "./fields";
import { Pane, WindowFrame } from "./window-frame";

/** What each pane holds, in plain words. */
function paneHint(pane: JohariPane, name: string): string {
  switch (pane) {
    case "open":
      return `Picked by ${name} and by others.`;
    case "blind":
      return `Picked by others, not by ${name}.`;
    case "hidden":
      return `Picked by ${name} only.`;
    case "unknown":
      return "Picked by nobody.";
  }
}

const HOW: Record<"pass" | "paper", string> = {
  pass: "passed phone",
  paper: "paper",
};

/** As many people as are drawn one by one; more than this and it's a share. */
const HEADS = 8;

/** "3 of 5 people". */
const ofPeople = (count: number, of: number) => `${count} of ${of} people`;

export const JohariWindowView = forwardRef<
  HTMLHeadingElement,
  {
    window: KnowWindow | undefined;
    /** The person, as the page names them. */
    name: string;
  }
>(function JohariWindowView({ window: win, name }, headingRef) {
  const headingId = useId();
  const windowId = useId();
  const [open, setOpen] = useState(false);
  const windowRef = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false);
  const panes = johariPanes(win);
  const words = teamWords(win);
  const hasSelf = (win?.self ?? []).length > 0;

  // Focus the window's heading when it opens (not when it shows on load).
  useEffect(() => {
    if (open && opened.current) windowRef.current?.focus();
    opened.current = false;
  }, [open]);

  if (!win?.peers || !panes) return null;
  const peers = win.peers;

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3">
      <h3
        ref={headingRef}
        id={headingId}
        tabIndex={-1}
        className="break-words text-base font-semibold text-text outline-none"
      >
        Words the team picked for {name}
      </h3>
      <p className="text-xs text-sub">
        From {peers.people} people · {shortDay(peers.at)} · {HOW[peers.how]}
      </p>
      <ul className="space-y-1">
        {words.map((w) => (
          <li
            key={w.id}
            className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 border-b border-border py-1 text-sm"
          >
            <span className="min-w-0 break-words text-text">{w.label}</span>
            <span className="ml-auto flex shrink-0 items-center gap-2.5">
              {w.of <= HEADS ? (
                <Tally shape="head" count={w.count} of={w.of} />
              ) : (
                <Meter small value={w.count} max={w.of} className="w-28" />
              )}
              <span className="text-right font-data text-sub sm:min-w-32">
                {ofPeople(w.count, w.of)}
              </span>
            </span>
          </li>
        ))}
      </ul>

      {hasSelf ? (
        <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(
              // A name runs to 80 characters: the label wraps rather than push the page sideways.
              "min-touch-coarse h-auto max-w-full gap-1.5 whitespace-normal text-left [overflow-wrap:anywhere] md-fine:h-auto",
              open && "border-accent font-semibold"
            )}
            aria-pressed={open}
            aria-controls={open ? windowId : undefined}
            onClick={() => {
              opened.current = !open;
              setOpen(!open);
            }}
          >
            <Eye aria-hidden="true" />
            Show {name}&apos;s window
          </Button>
          <p className="min-w-0 text-xs text-sub">
            {KNOW_JOHARI_WINDOW_NOTE.replace(/\{name\}/g, name)}
          </p>
        </div>
      ) : (
        <p className="text-sm text-sub">{name} hasn&apos;t picked their own words yet.</p>
      )}

      {open && hasSelf && (
        <section id={windowId} aria-labelledby={`${windowId}-h`} className="min-w-0 space-y-2">
          <h3
            ref={windowRef}
            id={`${windowId}-h`}
            tabIndex={-1}
            className="break-words text-base font-semibold text-text outline-none"
          >
            {name}&apos;s window
          </h3>
          <WindowFrame name={name}>
            {JOHARI_PANES.map((pane) => (
              <Pane key={pane} pane={pane}>
                <h4 className="text-sm font-semibold text-text">{JOHARI_PANE_NAMES[pane]}</h4>
                <p className="text-xs text-sub">{paneHint(pane, name)}</p>
                {panes[pane].length === 0 ? (
                  <p className="text-sm text-sub">No words here.</p>
                ) : (
                  <ul className="space-y-0.5">
                    {panes[pane].map((w) => (
                      <li key={w.id} className="break-words text-sm text-text">
                        {w.label}
                        {w.count > 0 && (
                          <span className="text-sub"> ({ofPeople(w.count, panes.people)})</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Pane>
            ))}
          </WindowFrame>
        </section>
      )}
    </section>
  );
});
