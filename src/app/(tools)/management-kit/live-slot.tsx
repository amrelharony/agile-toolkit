"use client";

/**
 * The page's one live round, under the tabs: a delegation round on the kit's
 * own vote room. "Everyone on their own device" (Run a live round) asks
 * every phone at once; "One screen" (Enter counts) takes the fingers the
 * host counted, 1 to 7 per area. Either way the room shows totals only,
 * from the round's minN, and Save round writes each area's last round
 * (totals only) with Undo.
 *
 * The page keeps this mounted while a room is open, whatever tab is shown.
 * When the room opens, its subject is held: the board itself and the areas
 * asked, so the board picker, Amr or a sync never change the open round,
 * and the batch can't change until the room is closed. A board deleted from
 * outside the page while its room is open (one of Amr's verbs, or another
 * tab's change syncing in) keeps the room here, drawn from that snapshot,
 * until the host ends it: Save round then says the board has gone and
 * saves nothing. The page hears the room
 * open, change (revealed results unsaved or saved) and close
 * (`onLiveChange`), and ends it through `endRoomRef` before taking it away.
 *
 * No AI reads a room: this file imports no AI task, and nothing here sends
 * a round's answers anywhere but the board.
 */

import { useMemo, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { VoteRoundPanel } from "@/components/collab/vote-room/vote-round-panel";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { SectionCard } from "@/components/shared/section-card";
import { getToolById } from "@/lib/constants/tools";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import { DELEGATION_LEVELS } from "@/lib/management-kit/decks";
import {
  LIVE_BATCH_MAX,
  applyDelegationResult,
  defaultBatch,
  delegationQuestionnaire,
  goneAreas,
} from "@/lib/management-kit/live";
import {
  BOARD_TOO_BIG,
  areasText,
  fitsBoardRow,
  readDelegationBoards,
  spreadOf,
  talkAbout,
} from "@/lib/management-kit/model";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DelegationBoard, DelegationRound } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { LIVE_PICKER_REASON } from "./fields";
import { IN_A_ROUND, LevelPictures, Picks, SpreadBrace, stackHeights } from "./level-track";

/** The practices with a live round: one room at a time across them. */
export type MkPractice = "delegation" | "motivators" | "values";

/** The open room, as the page holds it: its practice, its subject, its minN and unsaved results. */
export type MkLiveRoom =
  | {
      practice: "delegation";
      boardId: string;
      areaIds: readonly string[];
      minN: number;
      unsaved: boolean;
    }
  | {
      practice: "motivators";
      /** The team view the change round adds to (null until there is one). */
      sortId: string | null;
      minN: number;
      unsaved: boolean;
    }
  | {
      practice: "values";
      /** The value set whose shortlist the round puts in order. */
      setId: string;
      minN: number;
      unsaved: boolean;
    };

/** Set while a room is open: ends it for every phone, before the page takes it away. */
export type MkLiveRoomRef = EndLiveRoomRef;

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** "2 areas the round asked aren't on the board any more" (deleted by Amr or a sync while it ran). */
const goneLine = (n: number) =>
  `${areasText(n)} the round asked ${n === 1 ? "isn't" : "aren't"} on the board any more`;

/** Said while a room is open on a board deleted from outside the page. */
export const BOARD_GONE_LINE =
  "This round's board isn't here any more, so its results can't be saved. Use End room when you're done.";

/** The hint for the talk after the reveal. */
export const ROUND_TALK_HINT =
  "Pick at once, then talk: whoever picked highest or lowest, say why if you're happy to.";

export function LiveSlot({
  board,
  onLiveChange,
  endRoomRef,
  onLog,
  crypto,
  blockedReason = null,
}: {
  /**
   * The board the round asks about (the page passes the open room's while
   * one is, or null once that board has left the store).
   */
  board: DelegationBoard | null;
  onLiveChange: (room: MkLiveRoom | null) => void;
  endRoomRef: MkLiveRoomRef;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
  /** Why this round can't start: another practice's live room is open (null when it can). */
  blockedReason?: string | null;
}) {
  const toolName = getToolById("management-kit")?.name ?? "Management Kit";
  /** The areas picked for the round, per board (null: the default batch). */
  const [picked, setPicked] = useState<{ boardId: string; ids: string[] } | null>(null);
  const [optional, setOptional] = useState(true);
  /** The open room's subject, held from the moment it opens: the board as it was then, and the areas asked. */
  const [held, setHeld] = useState<{
    boardId: string;
    areaIds: string[];
    board: DelegationBoard;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // One room brings several onLiveChange calls (opened, results shown,
  // saved): only the first after null is it opening.
  const wasOpen = useRef(false);

  // While a room is open it asks about the held board: the store's copy
  // while it's there, else the snapshot (it was deleted by Amr or a sync),
  // so the room never unmounts without the signed end.
  const boardGone = held !== null && !(board && board.id === held.boardId);
  const subject: DelegationBoard | null = held ? (boardGone ? held.board : board) : board;

  const chosen = useMemo(() => {
    if (!subject) return [];
    if (held && held.boardId === subject.id) return held.areaIds;
    const ids = picked && picked.boardId === subject.id ? picked.ids : defaultBatch(subject);
    return ids.filter((id) => subject.areas.some((a) => a.id === id));
  }, [subject, held, picked]);

  const sheet = useMemo(
    () => (subject ? delegationQuestionnaire(subject, chosen, { optional }) : null),
    [subject, chosen, optional]
  );

  if (!subject) return null;
  const hosting = held !== null;
  const example = isExampleId(subject.id);

  const toggle = (id: string, on: boolean) =>
    setPicked(() => {
      const base = chosen;
      const ids = on ? [...base.filter((x) => x !== id), id] : base.filter((x) => x !== id);
      return { boardId: subject.id, ids };
    });

  /** Totals only, onto the board the round was for (its questionnaire's id says which). */
  const save = (result: VoteRoundResult): false | (() => void) => {
    const cur = readDelegationBoards(ws().delegationBoards).find(
      (b) => `dlg:${b.id}`.slice(0, VOTE_LIMITS.maxIdChars) === result.questionnaireId
    );
    if (!cur) {
      setNote("That board isn't here any more. Nothing was saved.");
      return false;
    }
    const applied = applyDelegationResult(cur, result, nowIso());
    if (!applied) {
      const gone = goneAreas(cur, result);
      setNote(
        gone > 0
          ? `${goneLine(gone)}. Nothing was saved.`
          : `Fewer than ${result.minN} people answered every area. Nothing was saved.`
      );
      return false;
    }
    if (!fitsBoardRow(applied.board)) {
      setNote(BOARD_TOO_BIG);
      return false;
    }
    const before = new Map<string, DelegationRound | undefined>(
      cur.areas.map((a) => [a.id, a.lastRound])
    );
    const beforeThat = new Map<string, DelegationRound | undefined>(
      cur.areas.map((a) => [a.id, a.previousRound])
    );
    const changed = new Set(
      applied.board.areas.filter((a) => a.lastRound !== before.get(a.id)).map((a) => a.id)
    );
    ws().upsertDelegationBoard(applied.board);
    if (!isExampleId(cur.id)) {
      onLog(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED, {
        practice: "delegation",
        ballots: result.ballots,
        source: result.source === "live" ? "room" : "facilitator",
      });
    }
    const notes = [
      applied.withheld > 0
        ? `${areasText(applied.withheld)} fewer than ${result.minN} people answered kept their last round.`
        : "",
      applied.gone > 0
        ? `${goneLine(applied.gone)}, so ${applied.gone === 1 ? "its" : "their"} totals weren't saved.`
        : "",
    ].filter(Boolean);
    setNote(notes.length > 0 ? `Saved the round. ${notes.join(" ")}` : null);
    // Undo puts back each area's round as it was, keeping any other edit made since.
    return () => {
      const now = readDelegationBoards(ws().delegationBoards).find((b) => b.id === cur.id);
      if (!now) return;
      ws().upsertDelegationBoard({
        ...now,
        areas: now.areas.map((a) => {
          if (!changed.has(a.id)) return a;
          const { lastRound: _r, previousRound: _p, ...rest } = a;
          void _r;
          void _p;
          const old = before.get(a.id);
          const older = beforeThat.get(a.id);
          return {
            ...rest,
            ...(old ? { lastRound: old } : {}),
            ...(old && older ? { previousRound: older } : {}),
          };
        }),
      });
      setNote(null);
    };
  };

  return (
    <SectionCard
      title="Play a round"
      icon={Radio}
      titleSuffix={hosting ? "live" : undefined}
      contentClassName="space-y-4"
    >
      <p className="text-sm text-sub">
        Everyone picks a level for each area at once, from 1 (the leader decides alone) to 7 (the
        team decides alone). The room sees the totals only.
      </p>
      {boardGone && (
        <p role="status" className="text-sm text-warning">
          {BOARD_GONE_LINE}
        </p>
      )}
      {subject.areas.length === 0 ? (
        <p className="text-sm text-sub">Add a decision area to ask about first.</p>
      ) : (
        <fieldset className="min-w-0 space-y-2" disabled={hosting}>
          <legend className="text-sm font-semibold text-text">
            Areas to ask about ({chosen.length} of {LIVE_BATCH_MAX} at most)
          </legend>
          {hosting && <p className="text-xs text-sub">{LIVE_PICKER_REASON}</p>}
          {/* Every area shows on a phone: a short scroll box there hid the
              sixth, ticked area. From md the list scrolls in its box. */}
          <ul className="space-y-1 md:max-h-64 md:overflow-y-auto">
            {subject.areas.map((a) => {
              const on = chosen.includes(a.id);
              return (
                <li key={a.id} className="min-w-0">
                  <label className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-text pointer-fine:md:min-h-9">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && chosen.length >= LIVE_BATCH_MAX}
                      onChange={(e) => toggle(a.id, e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    />
                    <span className="min-w-0 break-words">
                      {a.text}
                      {a.level ? <span className="text-sub"> · agreed at {a.level}</span> : null}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <label className="flex min-h-11 items-center gap-2 text-sm text-text pointer-fine:md:min-h-9">
            <input
              type="checkbox"
              checked={optional}
              onChange={(e) => setOptional(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            Let people skip areas they don&apos;t know
          </label>
        </fieldset>
      )}
      {sheet && sheet.left.length > 0 && (
        <p className="text-sm text-sub">
          {areasText(sheet.left.length)} didn&apos;t fit in one live round. They wait for the next
          one.
        </p>
      )}
      {/* With nothing to ask yet the line above says so; a room already open stays. */}
      {(subject.areas.length > 0 || hosting) && (
        <VoteRoundPanel
          tool="management-kit"
          toolName={toolName}
          questionnaire={sheet?.questionnaire ?? null}
          blockedReason={hosting ? null : blockedReason}
          onSave={save}
          onLiveChange={(room) => {
            const opened = room !== null && !wasOpen.current;
            wasOpen.current = room !== null;
            if (room === null) {
              setHeld(null);
              onLiveChange(null);
              return;
            }
            const ids = opened
              ? (sheet?.questionnaire?.questions.map((q) => q.id) ?? [])
              : (held?.areaIds ?? []);
            if (opened) {
              setHeld({ boardId: subject.id, areaIds: ids, board: subject });
              setNote(null);
              if (!example) {
                onLog(MANAGEMENT_KIT_ACTIONS.ROUND_STARTED, {
                  practice: "delegation",
                  items: ids.length,
                });
              }
            }
            onLiveChange({
              practice: "delegation",
              boardId: held?.boardId ?? subject.id,
              areaIds: ids,
              minN: room.minN,
              unsaved: room.unsaved,
            });
          }}
          renderResults={(result) => <DelegationResults result={result} />}
          endRoomRef={endRoomRef}
          {...(crypto !== undefined ? { crypto } : {})}
        />
      )}
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </SectionCard>
  );
}

/**
 * A round's totals per area: how many picked each level, the spread, and
 * "Talk about this first" where the picks span three levels or more (those
 * listed first, the widest spread first). An area fewer people answered
 * than the round's minN shows no totals.
 */
export function DelegationResults({ result }: { result: VoteRoundResult }) {
  const width = (counts: readonly number[] | null) => {
    const s = counts ? spreadOf(counts) : null;
    return s ? s.high - s.low : -1;
  };
  const talk = result.questions
    .filter((q) => q.distribution && talkAbout(q.distribution))
    .sort((a, b) => width(b.distribution) - width(a.distribution));
  return (
    <div className="space-y-3">
      <p className="text-sm text-text">{ROUND_TALK_HINT}</p>
      {talk.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-semibold text-text">Talk about this first</p>
          <ol className="ink-steps space-y-2 pt-1 text-sm text-text">
            {talk.map((q) => (
              <li key={q.id} className="break-words">
                {q.text}
              </li>
            ))}
          </ol>
        </div>
      )}
      <LevelPictures className="max-w-md pt-2" />
      <ul className="space-y-5" aria-label="How the room picked each area">
        {result.questions.map((q) => {
          const s = q.distribution ? spreadOf(q.distribution) : null;
          return (
            <li key={q.id} className="min-w-0 space-y-1">
              <p className="break-words text-sm font-medium text-text">{q.text}</p>
              {!q.distribution ? (
                <p className="text-xs text-sub">
                  Fewer than {result.minN} people answered this one.
                </p>
              ) : (
                <>
                  <RoundPicks text={q.text} counts={q.distribution} />
                  {s && (
                    <p className="text-xs text-sub">
                      {s.low === s.high
                        ? `Everyone picked ${s.low}.`
                        : `Picks from ${s.low} to ${s.high}.`}
                      {talkAbout(q.distribution) && (
                        <span className="font-semibold text-text"> Talk about this first.</span>
                      )}
                    </p>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One area's picks: a stack of counters on each level, with the spread bracketed over them. */
function RoundPicks({ text, counts }: { text: string; counts: readonly number[] }) {
  const spread = spreadOf(counts);
  const { step, heights } = stackHeights(counts, IN_A_ROUND);
  return (
    <div className="max-w-md pt-1">
      {spread && spread.high > spread.low && (
        <SpreadBrace low={spread.low} high={spread.high} far={talkAbout(counts)} />
      )}
      <ol className="grid grid-cols-7" aria-label={`Picks for “${text}”`}>
        {DELEGATION_LEVELS.map((l, i) => {
          const n = counts[i] ?? 0;
          return (
            <li
              key={l.value}
              className={cn(
                "flex min-w-0 flex-col items-center justify-end pt-1 text-center text-xs",
                n > 0 ? "text-text" : "text-sub"
              )}
              aria-label={`${l.short}: ${n}`}
            >
              {n > 0 && <Picks count={n} step={step} height={heights[i]} size={IN_A_ROUND} />}
              <span className="block w-full border-t-2 border-text pt-0.5 font-semibold">
                {l.value}
              </span>
              {n}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
