"use client";

/**
 * A tool's entry point for a live quiz (Quiz, Know Each Other's Guess the
 * teammate, Ice Breaker's games): "Run a live quiz" asks for a name and the
 * quiz consent, then opens the room; no key or channel exists before that,
 * and the open room's own module (./host-quiz-room) loads only then. The
 * host picks when the leaderboard shows, the time to answer and whether
 * faster answers score more, then starts the game, and runs it question by
 * question.
 *
 * The game is taken as it is when the host presses Start (a snapshot): a
 * change to the tool's game afterwards waits for the next game. Nothing is
 * kept unless the tool passes `onSave` and the host presses Save results,
 * and then only how many got each question right: no names, no member ids
 * (`QuizRoundResult`). Without `onSave` (Guess the teammate, whose options
 * are names) there is no Save results, and nothing is ever unsaved.
 *
 * `onLiveChange` hears `{ unsaved }` while the room is open (and again when
 * it changes) and null when it closes, so the page can ask before taking
 * the room away; `endRoomRef` then ends it with the signed end, so phones
 * hear "The host ended the room". A room can end before the host closes it
 * (End room, 30 minutes idle, its 3-hour limit): `onRoomEndedChange` says
 * so, so the page stops saying it is live while its ended panel shows.
 *
 *   <QuizRoomHost tool="quiz" toolName="Quiz" game={game} onSave={saveRun}
 *     onLiveChange={setLive} endRoomRef={endRoomRef} />
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VisitorRoomConsent } from "@/components/collab/visitor-room-consent";
import { LiveRoomLimits } from "@/components/collab/run-modes";
import { liveOnlyReason } from "@/components/collab/live-room-reasons";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { part } from "@/components/shared/page-part";
import { signalGamification } from "@/lib/gamification/signal";
import type { QuizGame } from "@/lib/quiz/game";
import type { QuizRoundResult } from "@/lib/quiz/result";
import type { QuizRoomTool } from "@/lib/realtime/quiz-room/protocol";
import {
  clearVisitorIdentity,
  newVisitorRoomCode,
  saveVisitorIdentity,
} from "@/lib/realtime/visitor-rooms";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { useVoteRoomsAvailable } from "@/lib/realtime/vote-room/use-vote-room";
import { toast } from "@/lib/utils/toast";
import type { QuizSession } from "./host-quiz-room";

/**
 * A tool's save: store the result, and optionally return how to take it
 * out again (the kit offers Undo). `false` means nothing was stored, and
 * the tool has said why; Save results stays.
 */
export type SaveQuizResult = (result: QuizRoundResult) => void | false | (() => void);

export interface QuizRoomHostProps {
  tool: QuizRoomTool;
  /** Shown in the consent title and the panel, e.g. "Quiz". */
  toolName: string;
  /** The game to run (gameFromQuestions); null when the tool has none ready. */
  game: QuizGame | null;
  /** Why the tool can't run a live quiz now; shown instead of the button. A room already open stays. */
  blockedReason?: string | null;
  /** Save results: totals only, once per game. Absent: nothing is saved, and nothing is unsaved. */
  onSave?: SaveQuizResult;
  /** `{ unsaved }` while the room is open, null when it closes. */
  onLiveChange?: (live: { unsaved: boolean } | null) => void;
  /**
   * Told true once the open room has ended (End room, 30 minutes idle, its
   * 3-hour limit, or live rooms turned unavailable) while its ended panel
   * still shows, and false when the host closes that panel or the panel
   * goes. `onLiveChange` keeps reporting the room until Close, so results
   * not saved can still be asked about; a page goes by this to stop saying
   * the room is live, and to stop holding what only a live room needs.
   */
  onRoomEndedChange?: (ended: boolean) => void;
  /** Set while the room is open to a function that ends it for every phone (signed). */
  endRoomRef?: EndLiveRoomRef;
  /** The start button's words. */
  startLabel?: string;
  /** One line under the start button. */
  description?: ReactNode;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

/** The open room (./host-quiz-room): it loads once the host has agreed to open one. */
const HostQuizRoom = dynamic(
  part(() => import("./host-quiz-room").then((m) => m.HostQuizRoom)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Preparing the quiz…</p>,
  }
);

export function QuizRoomHost({
  startLabel = "Run a live quiz",
  description,
  crypto,
  blockedReason = null,
  onLiveChange,
  onRoomEndedChange,
  ...rest
}: QuizRoomHostProps) {
  const { tool, toolName, game } = rest;
  const availability = useVoteRoomsAvailable(crypto);
  const [consentOpen, setConsentOpen] = useState(false);
  const [session, setSession] = useState<QuizSession | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  useEffect(() => {
    if (session || !refocus.current) return;
    refocus.current = false;
    startRef.current?.focus();
  }, [session]);

  // Tell the tool while its room is open, and whether results are unsaved.
  const onLiveRef = useRef(onLiveChange);
  onLiveRef.current = onLiveChange;
  const [unsaved, setUnsaved] = useState(false);
  const hosting = session?.code ?? null;
  useEffect(() => {
    if (hosting === null) return;
    onLiveRef.current?.({ unsaved });
  }, [hosting, unsaved]);
  useEffect(() => {
    if (hosting === null) return;
    return () => onLiveRef.current?.(null);
  }, [hosting]);
  const onUnsavedChange = useCallback((u: boolean) => setUnsaved(u), []);

  // Tell the tool when the open room has ended, and when that's over.
  const [ended, setEnded] = useState(false);
  const onEndedRef = useRef(onRoomEndedChange);
  onEndedRef.current = onRoomEndedChange;
  const roomEnded = hosting !== null && ended;
  const endedReported = useRef(false);
  useEffect(() => {
    if (endedReported.current === roomEnded) return;
    endedReported.current = roomEnded;
    onEndedRef.current?.(roomEnded);
  }, [roomEnded]);
  useEffect(
    () => () => {
      if (!endedReported.current) return;
      endedReported.current = false;
      onEndedRef.current?.(false);
    },
    []
  );

  if (session) {
    return (
      <HostQuizRoom
        key={session.code}
        {...rest}
        blockedReason={blockedReason}
        crypto={crypto}
        session={session}
        onUnsavedChange={onUnsavedChange}
        onEndedChange={setEnded}
        onClosed={() => {
          clearVisitorIdentity(session.code);
          refocus.current = true;
          setUnsaved(false);
          setEnded(false);
          setSession(null);
        }}
      />
    );
  }

  if (blockedReason) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
        {blockedReason}
      </p>
    );
  }

  const pending = availability.reason === "auth-pending";
  const reason = liveOnlyReason(availability.reason);
  if (!availability.available && !pending) {
    return reason ? <p className="text-sm text-sub">{reason}</p> : null;
  }

  return (
    <div className="space-y-2">
      {description && <div className="text-sm text-sub">{description}</div>}
      <LiveRoomLimits />
      <Button
        ref={startRef}
        type="button"
        variant="toolkit"
        className="gap-1.5"
        disabled={pending || !game}
        onClick={() => setConsentOpen(true)}
      >
        <Radio className="h-4 w-4" aria-hidden="true" />
        {startLabel}
      </Button>
      {!game && <p className="text-xs text-sub">Add a question that&apos;s ready to play first.</p>}
      {pending && (
        <p role="status" className="text-xs text-sub">
          Checking whether live rooms work here…
        </p>
      )}
      <VisitorRoomConsent
        open={consentOpen}
        onOpenChange={setConsentOpen}
        mode="start"
        variant="quiz"
        toolName={toolName}
        onConfirm={(name) => {
          const code = newVisitorRoomCode();
          const identity = saveVisitorIdentity(code, name);
          if (!identity) {
            toast.error("Couldn't start the room. Try again.");
            return;
          }
          setConsentOpen(false);
          setSession({ code, identity, startedAt: Date.now() });
          signalGamification("invite-created", { toolId: tool });
        }}
      />
    </div>
  );
}
