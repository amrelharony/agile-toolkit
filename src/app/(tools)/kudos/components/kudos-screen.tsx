"use client";

/**
 * Show on a screen: the owner ticks the kudos to show on a team room's TV,
 * and the screen shows them six to a page, a page every 20 seconds, with
 * who sent each one hidden unless the owner shows it. Nothing is ticked to
 * start, and quick picks tick this sprint's or the last 30 days' kudos,
 * which the owner can still untick. Replies and example kudos never go on
 * the screen.
 *
 * The picks live here only: no store, no sync, nothing sent or broadcast,
 * and closing the screen forgets them. The screen is the wall view
 * (`WallView`), opened in the same click as "Show on the screen" so the
 * browser lets it go fullscreen. Loaded with next/dynamic on the first
 * click of the page's Show on a screen; only the signed-in owner sees it.
 */

import { useId, useMemo, useState, type RefObject } from "react";
import { Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { startPresenting } from "@/components/presentation/presentation-mode";
import { WallView } from "@/components/presentation/wall-view";
import type { Kudos } from "@/lib/stores/workspace-types";
import { RECENT_DAYS, lastDaysWindow, type RecognitionWindow } from "@/lib/kudos/recognition";
import {
  SCREEN_REFRESH_MS,
  onlyExamples,
  pageIndex,
  pageText,
  pickedKudos,
  quickPick,
  screenCandidates,
  screenPages,
} from "@/lib/kudos/screen";
import {
  KUDOS_SCREEN_ASK,
  KUDOS_SCREEN_EXAMPLES,
  KUDOS_SCREEN_NOTE,
} from "@/lib/site/org-disclosure";
import { useClientToday } from "@/hooks/use-client-today";
import { KudosCard } from "./kudos-card";
import { Pinned } from "./pinned";

/** One line of a message, for the picker's rows. */
const short = (text: string, max = 90) => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};

const dayOf = (sentAt: string) => {
  const d = new Date(sentAt);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    : "";
};

export function KudosScreen({
  open,
  onOpenChange,
  kudos,
  sprintWindow,
  onShown,
  returnFocus,
}: {
  /** The picker is open. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The owner's wall, as the page shows it. */
  kudos: readonly Kudos[];
  /** The sprint picked on the page, when it has dates: offers "This sprint's". */
  sprintWindow: RecognitionWindow | null;
  /** The screen opened with `count` cards: the page logs it (counts only). */
  onShown: (count: number, showFrom: boolean) => void;
  /** Where focus goes when the screen closes (the page's Show on a screen). */
  returnFocus: RefObject<HTMLButtonElement | null>;
}) {
  const today = useClientToday();
  const fromId = useId();
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [showFrom, setShowFrom] = useState(false);
  const [screen, setScreen] = useState(false);
  const candidates = useMemo(() => screenCandidates(kudos), [kudos]);
  const chosen = pickedKudos(candidates, picked);
  const examplesOnly = onlyExamples(kudos);

  /** Forget the picks: nothing is kept once the picker or the screen closes. */
  const forget = () => {
    setPicked(new Set());
    setShowFrom(false);
  };

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const show = () => {
    if (chosen.length === 0) return;
    // In the click itself, so the browser lets the screen go fullscreen.
    startPresenting();
    setScreen(true);
    onOpenChange(false);
    onShown(chosen.length, showFrom);
  };

  const close = () => {
    setScreen(false);
    forget();
    requestAnimationFrame(() => returnFocus.current?.focus());
  };

  const quick: { label: string; window: RecognitionWindow }[] = [
    ...(sprintWindow ? [{ label: "This sprint's", window: sprintWindow }] : []),
    ...(today ? [{ label: `Last ${RECENT_DAYS} days`, window: lastDaysWindow(today) }] : []),
  ];

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !screen) forget();
          onOpenChange(next);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Show kudos on a screen</DialogTitle>
            <DialogDescription>{KUDOS_SCREEN_NOTE}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-text">{KUDOS_SCREEN_ASK}</p>

          {candidates.length === 0 ? (
            <p role="status" className="text-sm text-sub">
              {examplesOnly ? KUDOS_SCREEN_EXAMPLES : "No kudos on the wall yet. Send one first."}
            </p>
          ) : (
            <>
              {quick.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-sub">Quick picks:</span>
                  {quick.map((q) => (
                    <Button
                      key={q.label}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="pointer-coarse:min-h-11"
                      onClick={() => setPicked(new Set(quickPick(candidates, q.window)))}
                    >
                      {q.label}
                    </Button>
                  ))}
                </div>
              )}
              <fieldset className="min-w-0 space-y-1">
                <legend className="mb-1 text-sm font-medium text-text">
                  Kudos on your wall ({chosen.length} ticked)
                </legend>
                <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
                  {candidates.map((k) => {
                    const id = `kudos-screen-${k.id}`;
                    return (
                      <li key={k.id} className="min-w-0">
                        <label
                          htmlFor={id}
                          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border bg-card px-3 py-2"
                        >
                          <input
                            id={id}
                            type="checkbox"
                            className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
                            checked={picked.has(k.id)}
                            onChange={() => toggle(k.id)}
                          />
                          <span className="min-w-0 flex-1 break-words text-sm text-text">
                            <span className="font-medium">To {k.toName}:</span> {short(k.message)}
                            <span className="text-xs text-sub"> · {dayOf(k.sentAt)}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              <div className="flex min-h-11 items-center gap-3">
                <Switch id={fromId} checked={showFrom} onCheckedChange={setShowFrom} />
                <label htmlFor={fromId} className="cursor-pointer text-sm text-text">
                  Show who sent each one
                </label>
              </div>
            </>
          )}

          <DialogFooter>
            <Button type="button" className="gap-1.5" disabled={chosen.length === 0} onClick={show}>
              <Tv aria-hidden="true" />
              Show on the screen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <WallView open={screen} onClose={close} title="Kudos" refreshMs={SCREEN_REFRESH_MS}>
        {({ n }) => {
          const pages = screenPages(chosen);
          if (pages.length === 0) {
            return <p className="text-sub">Nothing to show: the ticked kudos have gone.</p>;
          }
          const at = pageIndex(n, pages.length);
          return (
            <div className="flex h-full flex-col gap-4">
              {/* The cards hang on a rail, their tape over it. */}
              <ul className="grid flex-1 grid-cols-1 gap-4 border-t-[3px] border-text pt-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {pages[at].map((k) => (
                  <li key={k.id} className="min-w-0">
                    <Pinned id={k.id}>
                      <KudosCard kudos={k} compact excludeInteractive hideFrom={!showFrom} />
                    </Pinned>
                  </li>
                ))}
              </ul>
              {pages.length > 1 && (
                <p className="text-base text-sub">{pageText(at, pages.length)}</p>
              )}
            </div>
          );
        }}
      </WallView>
    </>
  );
}
