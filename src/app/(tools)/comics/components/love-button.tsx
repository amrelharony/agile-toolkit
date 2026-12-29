"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { EVENT_SCENES } from "@/components/agent/mascot/engine/scenes";
import { playEventScene, storyFeedbackKey, useVisitOnce } from "@/lib/agent/mascot/event-scenes";
import { isLoveCounted, isLoved, setLoveCounted, setLoved } from "@/lib/comics/reading";
import { SHOW_READERS_AT } from "@/lib/comics/stats";
import { sendStats } from "@/lib/comics/stats-client";
import { HEART } from "@/lib/ink/drawings/marks";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { useCounting } from "./use-counting";

/** The house heart in the button's own ink: a pen outline, then painted red once it's given. */
const heart = (loved: boolean): InkDrawing => ({
  ...HEART,
  name: loved ? "heart-given" : "heart-open",
  strokes: HEART.strokes.map((s) => ({
    ...s,
    tone: "ink",
    fill: loved ? "danger" : undefined,
  })),
});
const OPEN_HEART = heart(false);
const GIVEN_HEART = heart(true);
/** High contrast leaves paint out, but a given heart has to look full there too. */
const FULL_IN_HC =
  "[.hc_&_.ink-fill]:inline [.hc_&_.ink-fill]:fill-current [.hc_&_.ink-fill]:opacity-100";

/** Said when a press couldn't be counted: the heart stays on this device. */
export const NOT_COUNTED = "That couldn't be counted just now.";

/**
 * The line beside the heart: how many readers love the story. `own` is whether
 * this reader's love is among them, so "You love this" never hides another
 * reader's love behind one the server didn't count; `pressed` is whether the
 * heart is on, so a heart that wasn't counted never sits beside "Be the first".
 */
export function lovesLabel(count: number, own = false, pressed = own): string {
  if (own && count <= 1) return "You love this";
  if (count <= 0) return pressed ? "No loves counted yet" : "Be the first to love this";
  return `${count} ${count === 1 ? "reader loves" : "readers love"} this`;
}

/**
 * The whole line beside the heart, shown and announced after a press: the
 * count, and, when this visit knows the reader's heart isn't among it
 * (`uncounted`: a send failed, or the press wasn't sent), that it isn't. A
 * counted mark missing from this device (after a restore, or storage wiped)
 * proves nothing, so says nothing.
 */
export function heartLine(count: number, own = false, pressed = own, uncounted = false): string {
  const line = lovesLabel(count, own, pressed);
  return pressed && !own && uncounted && count > 0 ? `${line} (yours isn't counted)` : line;
}

/** Whether this browser can hold a lock across its tabs (Web Locks). */
function canLock(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.locks?.request === "function";
}

/** "Read by N readers", once enough have finished the story to say so. */
export function readersLabel(count: number): string | null {
  return count >= SHOW_READERS_AT ? `Read by ${count} readers` : null;
}

/** Runs `task` with this story's heart to itself across the browser's tabs, where it can. */
function exclusive(ep: number, task: () => Promise<void>): Promise<void> {
  const locks = canLock() ? navigator.locks : undefined;
  if (!locks) return task();
  return locks.request(`agile-toolkit:comics:love:${ep}`, task).then(() => undefined);
}

/**
 * "Love this": one heart per browser (the reading record), counted anonymously
 * (/api/comics/stats) and taken back by pressing again, beside how many readers
 * love the story and, from SHOW_READERS_AT, how many have read it. The counts
 * are the page's when it was built; after a press, the server's fresh ones.
 *
 * Only a love the server counted is ever taken back from its count (the
 * device's counted mark, lib/comics/reading), so the owner's own presses, a
 * press while sign-in is still being checked, or one that failed to send can't
 * cancel another reader's love. One send at a time for the story across the
 * browser's tabs (Web Locks, where there are any): each sends what the reader
 * wants now if the server doesn't hold it already, so quick taps, or taps in a
 * second tab, never send a love twice; a tab that finds another sent its press
 * catches its count up (a press on a stale heart goes through the lock too,
 * and only catches up where there's no lock to wait on).
 * A press the server didn't count (or that isn't sent: the owner's, one before
 * sign-in settles) leaves the count as the server has it, and the line says
 * this visit's heart isn't counted; it isn't sent again by itself, since the
 * owner's presses must never be. When the browser can't keep the heart
 * (storage blocked or full) it works for the visit but sends nothing: with no
 * record, every visit could add another love.
 *
 * The label stays "Love this" (aria-pressed and the filled heart say it's on),
 * so the button never changes width. The line beside it isn't a live region,
 * since it changes on mount for a returning reader; a press's outcome is
 * announced on its own.
 *
 * `children` sit right after the heart, before that line (the story's Share),
 * so the line changing never moves them. On a phone the line takes a row of
 * its own, so its length can't change the row's height after mount.
 */
export function LoveButton({
  ep,
  initialLoves,
  initialReaders = 0,
  children,
}: {
  ep: number;
  initialLoves: number;
  initialReaders?: number;
  children?: ReactNode;
}) {
  const counting = useCounting();
  const [loved, setLovedState] = useState(false);
  // The server's count as last heard, and whether it holds this browser's love,
  // with a ref for reading it outside a render.
  const [server, setServerState] = useState({
    loves: initialLoves,
    readers: initialReaders,
    held: false,
  });
  const serverNow = useRef(server);
  const setServer = useCallback((next: typeof server) => {
    serverNow.current = next;
    setServerState(next);
  }, []);
  // This visit knows the reader's heart isn't counted: a send failed, or the
  // press wasn't sent. Never guessed from a missing counted mark.
  const [uncounted, setUncountedState] = useState(false);
  const uncountedNow = useRef(false);
  const setUncounted = useCallback((value: boolean) => {
    uncountedNow.current = value;
    setUncountedState(value);
  }, []);
  const [sending, setSending] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // Once the browser couldn't keep the heart, this visit works from memory.
  const memoryOnly = useRef(false);
  const inFlight = useRef(false);
  // Shared with Seen this at work: the story's first feedback of the visit.
  const feedbackOnce = useVisitOnce(storyFeedbackKey(ep));

  useEffect(() => {
    setLovedState(isLoved(ep));
    setServer({ ...serverNow.current, held: isLoveCounted(ep) });
  }, [ep, setServer]);

  // Another tab sent (or took back) this browser's love: count it in as the
  // server now has it. The new state, or null when nothing changed.
  const catchUp = () => {
    const s = serverNow.current;
    const held = isLoveCounted(ep);
    if (held === s.held) return null;
    const next = { ...s, held, loves: Math.max(0, s.loves + (held ? 1 : -1)) };
    setServer(next);
    return next;
  };

  // Send what the reader wants until the server holds it, or a send fails.
  const sync = () => {
    if (inFlight.current || memoryOnly.current) return;
    inFlight.current = true;
    setSending(true);
    setAnnouncement("");
    let outcome = "";
    let failed = false;
    void exclusive(ep, async () => {
      while (!memoryOnly.current) {
        const want = isLoved(ep);
        if (want === isLoveCounted(ep)) return;
        const answer = await sendStats(ep, [want ? "love" : "unlove"]);
        if (!answer) {
          failed = true;
          outcome = NOT_COUNTED;
          setUncounted(true);
          return;
        }
        if (!setLoveCounted(ep, want)) memoryOnly.current = true;
        setUncounted(false);
        setServer({
          ...serverNow.current,
          loves: answer.loves,
          readers: answer.readers,
          held: want,
        });
        outcome = heartLine(answer.loves, want);
      }
    })
      .catch(() => {
        failed = true;
      })
      .finally(() => {
        inFlight.current = false;
        setSending(false);
        // Another tab may have sent this press meanwhile. With nothing sent,
        // say what the line now says.
        const s = (memoryOnly.current ? null : catchUp()) ?? serverNow.current;
        const now = isLoved(ep);
        setAnnouncement(outcome || heartLine(s.loves, now && s.held, now, uncountedNow.current));
        // A press that came in as the lock was let go.
        if (!failed && !memoryOnly.current && isLoved(ep) !== isLoveCounted(ep)) sync();
      });
  };

  const toggle = () => {
    const next = !loved;
    const kept = memoryOnly.current ? "unavailable" : setLoved(ep, next);
    // Another tab got there first: this button catches up. When it counts, it
    // goes through the lock, so it waits for a send that other tab still has out.
    if (kept === "unchanged") {
      const now = isLoved(ep);
      setLovedState(now);
      const sends = counting && !memoryOnly.current;
      if (sends && canLock()) {
        sync();
        return;
      }
      // Without a lock, sending here could race a send that tab still has out,
      // so this tab only catches up. Whether that love is counted is unknown
      // unless this tab couldn't have sent it anyway.
      const s = catchUp() ?? serverNow.current;
      const uncounted = !sends && now && !s.held;
      setUncounted(uncounted);
      setAnnouncement(heartLine(s.loves, now && s.held, now, uncounted));
      return;
    }
    if (kept === "unavailable") memoryOnly.current = true;
    setLovedState(next);
    // A love given and kept on this device (not taken back, not another tab's): Amr
    // folds his card and holds it at the slot (x017.card), never dropping it in, since
    // whether it's counted isn't known yet. Once a visit, with Seen this at work.
    if (kept === "changed" && next) feedbackOnce(() => playEventScene(EVENT_SCENES.feedback));
    if (counting && !memoryOnly.current) {
      sync();
      return;
    }
    // Not sent: say what the line now says.
    const s = serverNow.current;
    setUncounted(next && !s.held);
    setAnnouncement(heartLine(s.loves, next && s.held, next, next && !s.held));
  };

  // While a press is being sent the count follows the heart; otherwise it's
  // the server's.
  const shown = sending
    ? Math.max(0, server.loves - (server.held ? 1 : 0) + (loved ? 1 : 0))
    : server.loves;
  const own = loved && (sending || server.held);
  const readersLine = readersLabel(server.readers);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        type="button"
        variant="outline"
        aria-pressed={loved}
        onClick={toggle}
        className={cn("min-h-11 gap-2 [&_svg]:size-5", loved && "border-accent text-accent")}
      >
        <InkArt
          drawing={loved ? GIVEN_HEART : OPEN_HEART}
          still
          rich={loved}
          className={loved ? FULL_IN_HC : undefined}
        />
        Love this
      </Button>
      {children}
      <p className="text-sm text-sub max-sm:basis-full">
        {heartLine(shown, own, loved, uncounted)}
        {readersLine ? ` · ${readersLine}` : null}
      </p>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
