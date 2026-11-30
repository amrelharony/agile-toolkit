"use client";

/**
 * Quiz rooms: one hook for both ends (built on `use-signed-room.ts`, which
 * holds the keys, the signed states, pinning, kick, end, the idle prompt
 * and the 3-hour limit).
 *
 * Host:
 *  - `start(game)` takes a snapshot of the game (later changes to the
 *    tool's game are ignored for this game's life) and opens its first
 *    question; `next`, `close`, `reveal`, `skip`, `openBoard`, `finish` and
 *    `addSeconds` run it by the rules in `host.ts`;
 *  - a timed question closes (and with `autoReveal`, reveals) by itself
 *    once its time and the grace are up, on the host's clock;
 *  - each answer is checked cheaply (seat, removed, a resend), decrypted
 *    in turn, applied and dropped: who picked what stays in the host's
 *    memory only. Its id goes into the state's acks (or nacks, with why),
 *    so the sender knows;
 *  - `answeredIds` is who answered the question on screen, for the host's
 *    own screen to tick: the room gets only the count;
 *  - `result()` is what a tool may save: how many got each question right,
 *    no names, no member ids, dated when the game ended (or, for a game
 *    the room's end cut short, when the room closed), not when it's saved.
 *
 * Participant:
 *  - `send(pick)` seals one answer to the host's key (padded to one size,
 *    with this tab's secret inside) and sends it, re-sending the same sealed
 *    answer until the host acknowledges it, three times at most;
 *  - the picks it locked in are kept for the tab's session (`memo.ts`), so
 *    a refresh still shows the answer as locked and sends an unconfirmed
 *    one again, until the room is over for this tab or it leaves: then
 *    they go (and the tab's secret too, once the room can't take this
 *    member back), so nothing it answered stays in the browser;
 *  - `myResult` is worked out in this browser from its own pick and the
 *    reveal's right answer, so a room that never shows a leaderboard can
 *    still say "Right";
 *  - `impersonated`: someone answered under this tab's member id first, so
 *    the host takes nothing from it under that id.
 *
 * The question's timer rides in the quiz's own state, anchored to this
 * device's clock on receipt: the components keep the room-extras timer off.
 * Nothing is written anywhere: the tool saves `result()`, and only when the
 * host asks.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { SIGNED_ROOM_VERSION } from "../signed-room";
import {
  isSignedRoomClosed,
  useSignedRoom,
  type SignedRoom,
  type SignedRoomStatus,
} from "../use-signed-room";
import { anchorRoomTimer, type RoomTimer } from "../room-timer";
import type { VisitorIdentity } from "../visitor-rooms";
import type { VoteCrypto } from "../vote-room/crypto";
import { isValidPick, type QuizGame } from "@/lib/quiz/game";
import { scoreAnswer } from "@/lib/quiz/score";
import type { QuizPhase } from "@/lib/quiz/limits";
import type { QuizRoundResult } from "@/lib/quiz/result";
import {
  QUIZ_ROOM_EVENTS,
  QUIZ_ROOM_LIMITS,
  padQuizAnswer,
  quizAnswerAad,
  quizControlInput,
  quizStateInput,
  readQuizAnswerEnvelope,
  readQuizState,
  readSealedQuizAnswer,
  type QuizAnswerEnvelope,
  type QuizBoardRow,
  type QuizGameWire,
  type QuizQuestionWire,
  type QuizRefusal,
  type QuizRevealWire,
  type QuizRoomTool,
  type QuizStateBody,
} from "./protocol";
import {
  addSeconds as addSecondsTo,
  answeredIds as answeredIdsOf,
  applyAnswer,
  closeQuestion,
  dropPlayer,
  emptyQuiz,
  finishGame,
  hasNextQuestion,
  openBoard as openBoardIn,
  openQuestion,
  quizResult,
  quizView,
  revealQuestion,
  skipQuestion,
  startGame,
  timeIsUp,
  type HostQuiz,
} from "./host";
import { clearPickMemo, readPickMemo, tabSecret, writePickMemo, type QuizPickMemo } from "./memo";

/** Participant: the waits before each resend of an unacknowledged answer. */
export const QUIZ_RESEND_DELAYS_MS = [2_000, 4_000, 8_000];

/**
 * Participant: the ends after which the room can't take this member back
 * (the host ended it, it ran out of time, or the host removed them), so
 * the tab's secret goes with its picks. After leaving, or with the host
 * away, the secret stays: a rejoin from this tab is the same player.
 */
const GONE_FOR_GOOD: ReadonlySet<SignedRoomStatus> = new Set<SignedRoomStatus>([
  "ended",
  "expired",
  "kicked",
]);

interface QuizRoomBaseOptions {
  tool: QuizRoomTool;
  code: string;
  identity: VisitorIdentity;
  /** Tests inject a fake. Defaults to WebCrypto (`webVoteCrypto()`); null means none. */
  crypto?: VoteCrypto | null;
}

export interface UseQuizRoomHostOptions extends QuizRoomBaseOptions {
  role: "host";
  startedAt?: number;
}

export interface UseQuizRoomParticipantOptions extends QuizRoomBaseOptions {
  role: "participant";
  /** From the join link's `#k=` (`readVoteLinkFragment`). */
  hostFingerprint: string | null;
}

export type UseQuizRoomOptions = UseQuizRoomHostOptions | UseQuizRoomParticipantOptions;

/** The quiz as a screen draws it: the room's view, its timer on this device's clock. */
export interface QuizScreen {
  game: QuizGameWire | null;
  phase: QuizPhase;
  question: QuizQuestionWire | null;
  timer: RoomTimer | null;
  /** Players here now (the host not counted). */
  here: number;
  answered: number;
  reveal: QuizRevealWire | null;
  board: QuizBoardRow[] | null;
}

/** What `send` did: sent (the host's answer comes later), or why not. */
export type QuizSendResult = "sent" | "closed" | "late" | "already" | "bad-answer" | "failed";

/** This tab's answer to the question on screen. */
export interface MyQuizAnswer {
  /** Display indexes, as locked in. */
  pick: number[];
  /** "sending" until the host acknowledges it, then "locked". */
  status: "sending" | "locked";
}

/** How this tab's answer did, once the answer shows. */
export interface MyQuizResult {
  right: boolean;
  /** 0 to 1. */
  fraction: number;
  /** Points worked out here; null when they can't be (speed scoring counts the host's clock). */
  points: number | null;
}

export interface QuizRoom extends Pick<
  SignedRoom,
  | "status"
  | "endReason"
  | "role"
  | "selfId"
  | "hostId"
  | "hostName"
  | "members"
  | "removedIds"
  | "joinPath"
  | "endsAt"
  | "idlePrompt"
  | "keepOpen"
  | "end"
  | "leave"
  | "extras"
> {
  /** The quiz as the room sees it; null on a participant's side before the first state. */
  screen: QuizScreen | null;
  /** Host: remove a member, and their row on the board. */
  kick: (id: string) => void;
  // Participant
  /** This tab's answer to the question on screen, or null. */
  mine: MyQuizAnswer | null;
  /** This tab's answer against the reveal, or null (no reveal, or no answer). */
  myResult: MyQuizResult | null;
  /** The last answer the host refused, and why (cleared by the next send or question). */
  lastRefusal: QuizRefusal | null;
  /** The host didn't confirm this tab's last answer after every resend. */
  unconfirmed: boolean;
  /**
   * Participant: someone answered under this tab's member id first, so the
   * host takes nothing from it. Host: an answer came under a member's id
   * from a tab that isn't theirs, and was refused.
   */
  impersonated: boolean;
  send: (pick: number[]) => Promise<QuizSendResult>;
  // Host
  /** Start `game` (a snapshot) and open its first question. False if it can't. */
  start: (game: QuizGame) => boolean;
  /** The next question, after a reveal or the leaderboard; false after the last or elsewhere. */
  next: () => boolean;
  close: () => boolean;
  reveal: () => boolean;
  skip: () => boolean;
  openBoard: () => boolean;
  finish: () => boolean;
  addSeconds: (seconds: number) => boolean;
  /** Host: another question follows the one on screen. */
  hasNext: boolean;
  /** Host: who answered the question on screen (never sent). */
  answeredIds: ReadonlySet<string>;
  /** Host: the game's result as a tool may save it (no names, no ids), dated when it ended, or null. */
  result: () => QuizRoundResult | null;
  /** Host: the run's own id (new each start), for saving a result once. */
  runId: string | null;
}

interface PendingAnswer {
  iid: string;
  q: string;
  envelope: QuizAnswerEnvelope;
  resends: number;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

function samePick(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function useQuizRoom(opts: UseQuizRoomOptions): QuizRoom {
  const { tool, role } = opts;
  const selfId = opts.identity.id;

  // Host.
  const quizRef = useRef<HostQuiz>(emptyQuiz());
  const acksRef = useRef<string[]>([]);
  const nacksRef = useRef<{ iid: string; why: QuizRefusal }[]>([]);
  const hereRef = useRef(0);
  const [hostVersion, setHostVersion] = useState(0);
  // Participant.
  const [state, setState] = useState<{ body: QuizStateBody; receivedAt: number } | null>(null);
  const [memo, setMemo] = useState<QuizPickMemo>(() =>
    role === "participant" ? readPickMemo(opts.code, selfId) : {}
  );
  const memoRef = useRef(memo);
  memoRef.current = memo;
  const [lastRefusal, setLastRefusal] = useState<QuizRefusal | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [impersonated, setImpersonated] = useState(false);
  const pendingRef = useRef<Map<string, PendingAnswer>>(new Map());
  const resendTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const secretRef = useRef<string | null>(null);
  const tabSecretNow = useCallback(() => {
    if (secretRef.current === null) {
      secretRef.current = tabSecret(opts.code, selfId, () => nanoid(21));
    }
    return secretRef.current;
  }, [opts.code, selfId]);
  // Set below, once the handlers it calls exist; the core calls it only after render.
  const onStateRef = useRef<(msg: QuizStateBody) => void>(() => {});

  const core = useSignedRoom<QuizStateBody>({
    tool,
    code: opts.code,
    identity: opts.identity,
    role,
    hostFingerprint: opts.role === "participant" ? opts.hostFingerprint : null,
    startedAt: opts.role === "host" ? opts.startedAt : undefined,
    crypto: opts.crypto,
    events: QUIZ_ROOM_EVENTS,
    stateInput: quizStateInput,
    controlInput: quizControlInput,
    readState: (raw) => readQuizState(raw, tool),
    maxStateChars: QUIZ_ROOM_LIMITS.maxStateChars,
    stateThrottleMs: QUIZ_ROOM_LIMITS.stateThrottleMs,
    buildBody: () => ({
      ...quizView(quizRef.current, hereRef.current),
      at: Date.now(),
      acks: acksRef.current.slice(-QUIZ_ROOM_LIMITS.maxAcks),
      nacks: nacksRef.current.slice(-QUIZ_ROOM_LIMITS.maxNacks),
    }),
    onState: (msg) => onStateRef.current(msg),
    tooBigMessage: "This quiz is too big to share live. Shorten its longest questions or options.",
  });
  const { room, activeRef, scheduleState, touch, admitted, removedRef, keysRef, pinnedRef } = core;
  const cryptoImpl = core.crypto;
  const { subscribeToEvent, broadcast } = room;

  // Players here: everyone in the channel but the host, and not removed.
  const hostId = role === "host" ? selfId : core.hostId;
  hereRef.current = core.members.filter(
    (m) => m.id !== hostId && !core.removedIds.has(m.id)
  ).length;
  const membersRef = useRef(core.members);
  membersRef.current = core.members;

  // ── Host ─────────────────────────────────────────────────────────

  const publishHost = useCallback(() => setHostVersion((n) => n + 1), []);

  const changeQuiz = useCallback(
    (next: HostQuiz): boolean => {
      if (role !== "host" || !activeRef.current || next === quizRef.current) return false;
      quizRef.current = next;
      publishHost();
      touch();
      scheduleState();
      return true;
    },
    [activeRef, publishHost, role, scheduleState, touch]
  );

  const answer = useCallback((iid: string, why: QuizRefusal | null) => {
    if (why === null) {
      acksRef.current = [...acksRef.current.filter((x) => x !== iid), iid].slice(
        -QUIZ_ROOM_LIMITS.maxAcks
      );
    } else {
      nacksRef.current = [...nacksRef.current.filter((x) => x.iid !== iid), { iid, why }].slice(
        -QUIZ_ROOM_LIMITS.maxNacks
      );
    }
  }, []);

  // Answers are opened one after another, in the order they arrived.
  const openQueueRef = useRef<Promise<void>>(Promise.resolve());
  const waitingRef = useRef(0);

  useEffect(() => {
    if (role !== "host") return;
    return subscribeToEvent(QUIZ_ROOM_EVENTS.answer, (raw) => {
      if (!activeRef.current || !cryptoImpl) return;
      const env = readQuizAnswerEnvelope(raw);
      if (!env || env.by === selfId) return;
      // Cheap checks first, so a flood costs no decryption.
      if (removedRef.current.has(env.by) || !admitted().has(env.by)) return;
      if (quizRef.current.recent.includes(`${env.by}:${env.iid}`)) {
        scheduleState(); // a resend whose answer went missing
        return;
      }
      if (waitingRef.current >= QUIZ_ROOM_LIMITS.maxPlayers * 4) return;
      waitingRef.current += 1;
      openQueueRef.current = openQueueRef.current
        .then(async () => {
          const keys = keysRef.current;
          if (!keys || !activeRef.current) return;
          const plain = await cryptoImpl.open(keys, env, quizAnswerAad(env.by, env.iid));
          if (plain === null || !activeRef.current) return;
          const sealed = readSealedQuizAnswer(plain);
          if (!sealed) return;
          const name = membersRef.current.find((m) => m.id === env.by)?.name ?? null;
          const res = applyAnswer(quizRef.current, {
            by: env.by,
            iid: env.iid,
            intent: sealed.intent,
            secret: sealed.secret,
            name,
            now: Date.now(),
            admitted: admitted(),
            removed: removedRef.current,
          });
          if ("duplicate" in res) {
            scheduleState();
            return;
          }
          answer(env.iid, "ack" in res ? null : res.nack.why);
          // Someone answered under another member's id: the host sees a warning.
          if ("nack" in res && res.nack.why === "not-yours") setImpersonated(true);
          quizRef.current = res.quiz;
          publishHost();
          if ("ack" in res) touch();
          scheduleState();
        })
        .catch(() => {})
        .finally(() => {
          waitingRef.current -= 1;
        });
    });
  }, [
    activeRef,
    admitted,
    answer,
    cryptoImpl,
    keysRef,
    publishHost,
    removedRef,
    role,
    scheduleState,
    selfId,
    subscribeToEvent,
    touch,
  ]);

  // A timed question closes (and reveals, with auto-reveal) once its time
  // and the grace are up, on the host's own clock.
  const hostTimer = role === "host" ? quizRef.current.timer : null;
  const hostPhase = role === "host" ? quizRef.current.phase : null;
  useEffect(() => {
    if (role !== "host" || hostPhase !== "question" || !hostTimer || hostTimer.endsAt === null) {
      return;
    }
    const wait = Math.max(0, hostTimer.endsAt + QUIZ_ROOM_LIMITS.graceMs - Date.now()) + 1;
    const t = setTimeout(() => {
      const h = quizRef.current;
      if (!timeIsUp(h, Date.now())) return;
      changeQuiz(h.game?.autoReveal ? revealQuestion(h) : closeQuestion(h));
    }, wait);
    return () => clearTimeout(t);
    // hostVersion: a new question or more time re-arms it.
  }, [changeQuiz, hostPhase, hostTimer, hostVersion, role]);

  const start = useCallback(
    (game: QuizGame) => {
      if (role !== "host") return false;
      const snapshot: QuizGame = {
        ...game,
        questions: game.questions.map((q) => ({
          ...q,
          options: [...q.options],
          answer: [...q.answer],
          order: [...q.order],
        })),
      };
      const next = startGame(
        quizRef.current,
        snapshot,
        { game: nanoid(12), questions: snapshot.questions.map(() => nanoid(12)) },
        Date.now()
      );
      if (next === quizRef.current) return false;
      acksRef.current = [];
      nacksRef.current = [];
      return changeQuiz(next);
    },
    [changeQuiz, role]
  );

  const step = useCallback(
    (f: (h: HostQuiz, now: number) => HostQuiz) => changeQuiz(f(quizRef.current, Date.now())),
    [changeQuiz]
  );
  const next = useCallback(() => step(openQuestion), [step]);
  const close = useCallback(() => step((h) => closeQuestion(h)), [step]);
  const reveal = useCallback(() => step((h) => revealQuestion(h)), [step]);
  const skip = useCallback(() => step(skipQuestion), [step]);
  const openBoard = useCallback(() => step((h) => openBoardIn(h)), [step]);
  const finish = useCallback(() => step((h, now) => finishGame(h, now)), [step]);
  const addSeconds = useCallback(
    (seconds: number) => step((h, now) => addSecondsTo(h, seconds, now)),
    [step]
  );

  const kick = useCallback(
    (id: string) => {
      core.kick(id);
      if (role !== "host") return;
      const nextQuiz = dropPlayer(quizRef.current, id);
      if (nextQuiz !== quizRef.current) {
        quizRef.current = nextQuiz;
        publishHost();
        scheduleState();
      }
    },
    [core, publishHost, role, scheduleState]
  );

  // A game cut short by the room closing ended then, not when its result is saved.
  const closedAtRef = useRef<number | null>(null);
  const roomClosed = isSignedRoomClosed(core.status);
  if (roomClosed && closedAtRef.current === null) closedAtRef.current = Date.now();
  if (!roomClosed) closedAtRef.current = null;

  const result = useCallback(
    () =>
      role === "host"
        ? quizResult(
            quizRef.current,
            tool,
            new Date(closedAtRef.current ?? Date.now()).toISOString()
          )
        : null,
    [role, tool]
  );

  // ── Participant ──────────────────────────────────────────────────

  /** The room is over for this tab, or it left: nothing more is written. */
  const forgottenRef = useRef(false);
  const saveMemo = useCallback(
    (change: (m: QuizPickMemo) => QuizPickMemo) => {
      const nextMemo = change(memoRef.current);
      if (nextMemo === memoRef.current) return;
      memoRef.current = nextMemo;
      setMemo(nextMemo);
      if (!forgottenRef.current) writePickMemo(opts.code, selfId, nextMemo);
    },
    [opts.code, selfId]
  );

  // The room is over for this tab, or it left: what it kept goes (`memo.ts`).
  const forgetPicks = useCallback(
    (secret: boolean) => {
      if (role !== "participant") return;
      forgottenRef.current = true;
      clearPickMemo(opts.code, selfId, { secret });
      if (Object.keys(memoRef.current).length > 0) {
        memoRef.current = {};
        setMemo({});
      }
    },
    [opts.code, role, selfId]
  );
  const status = core.status;
  useEffect(() => {
    if (isSignedRoomClosed(status)) forgetPicks(GONE_FOR_GOOD.has(status));
  }, [forgetPicks, status]);
  const coreLeave = core.leave;
  // The page goes as soon as the person leaves, so the picks go here, not on the status.
  const leave = useCallback(() => {
    coreLeave();
    forgetPicks(false);
  }, [coreLeave, forgetPicks]);

  const clearResend = useCallback((iid: string) => {
    const t = resendTimersRef.current.get(iid);
    if (t !== undefined) clearTimeout(t);
    resendTimersRef.current.delete(iid);
  }, []);

  useEffect(
    () => () => {
      resendTimersRef.current.forEach((t) => clearTimeout(t));
      resendTimersRef.current.clear();
    },
    []
  );

  /** An answer this tab sent was answered (or never will be). */
  const settle = useCallback(
    (p: PendingAnswer, outcome: "acked" | QuizRefusal | "unconfirmed") => {
      pendingRef.current.delete(p.iid);
      clearResend(p.iid);
      if (outcome === "acked" || outcome === "already") {
        // "already": the host holds this member's answer (from before a refresh): it stands.
        saveMemo((m) =>
          m[p.q] && !m[p.q].acked ? { ...m, [p.q]: { ...m[p.q], acked: true } } : m
        );
        return;
      }
      if (outcome === "unconfirmed") {
        setUnconfirmed(true);
      } else {
        setLastRefusal(outcome);
        if (outcome === "not-yours") setImpersonated(true);
      }
      // Not taken (or never confirmed): the pick is open again.
      saveMemo((m) => {
        if (!m[p.q]) return m;
        const rest = { ...m };
        delete rest[p.q];
        return rest;
      });
    },
    [clearResend, saveMemo]
  );

  const scheduleResend = useCallback(
    (p: PendingAnswer) => {
      clearResend(p.iid);
      const wait = QUIZ_RESEND_DELAYS_MS[p.resends];
      if (wait === undefined) return;
      resendTimersRef.current.set(
        p.iid,
        setTimeout(() => {
          resendTimersRef.current.delete(p.iid);
          const now = pendingRef.current.get(p.iid);
          if (!now || !activeRef.current) return;
          if (now.resends >= QUIZ_RESEND_DELAYS_MS.length - 1) {
            settle(now, "unconfirmed");
            return;
          }
          broadcast(QUIZ_ROOM_EVENTS.answer, now.envelope);
          now.resends += 1;
          scheduleResend(now);
        }, wait)
      );
    },
    [activeRef, broadcast, clearResend, settle]
  );

  /**
   * Seal `pick` for question `q` to the pinned host and send it. The pick
   * goes into the tab's memo (so the page shows it as locked in) only once
   * it is sealed and on its way: a seal that fails or finds the room gone
   * leaves the answer form, and the reason it gets, where they were.
   */
  const seal = useCallback(
    async (q: string, pick: number[]): Promise<"sent" | "failed" | "closed"> => {
      const pinned = pinnedRef.current;
      if (role !== "participant" || !activeRef.current || !pinned || !cryptoImpl) return "closed";
      const plain = padQuizAnswer({ t: "answer", q, pick }, tabSecretNow());
      if (plain === null) return "failed";
      const iid = nanoid(12);
      let sealed: { epk: string; iv: string; ct: string };
      try {
        sealed = await cryptoImpl.seal(pinned.ecdh, quizAnswerAad(selfId, iid), plain);
      } catch {
        return "failed";
      }
      if (!activeRef.current || pinnedRef.current?.ecdh !== pinned.ecdh) return "closed";
      const envelope: QuizAnswerEnvelope = { v: SIGNED_ROOM_VERSION, by: selfId, iid, ...sealed };
      const pending: PendingAnswer = { iid, q, envelope, resends: 0 };
      pendingRef.current.set(iid, pending);
      saveMemo((m) =>
        m[q] && samePick(m[q].pick, pick) ? m : { ...m, [q]: { pick: [...pick], acked: false } }
      );
      broadcast(QUIZ_ROOM_EVENTS.answer, envelope);
      scheduleResend(pending);
      return "sent";
    },
    [
      activeRef,
      broadcast,
      cryptoImpl,
      pinnedRef,
      role,
      saveMemo,
      scheduleResend,
      selfId,
      tabSecretNow,
    ]
  );

  /** A kept pick that couldn't go again after a refresh: the pick is open again, and the page says so. */
  const dropKept = useCallback(
    (q: string, pick: readonly number[]) => {
      saveMemo((m) => {
        if (!m[q] || m[q].acked || !samePick(m[q].pick, pick)) return m;
        const rest = { ...m };
        delete rest[q];
        return rest;
      });
      setUnconfirmed(true);
    },
    [saveMemo]
  );

  const resentRef = useRef<Set<string>>(new Set());
  const sealingRef = useRef<Set<string>>(new Set());
  const lastQuestionRef = useRef<string | null>(null);

  onStateRef.current = (msg) => {
    setState({ body: msg, receivedAt: Date.now() });
    const qid = msg.question?.id ?? null;
    if (qid !== lastQuestionRef.current) {
      lastQuestionRef.current = qid;
      setLastRefusal(null);
      setUnconfirmed(false);
    }
    const acks = new Set(msg.acks);
    const nacks = new Map(msg.nacks.map((n) => [n.iid, n.why]));
    pendingRef.current.forEach((p) => {
      if (acks.has(p.iid)) settle(p, "acked");
      else if (nacks.has(p.iid)) settle(p, nacks.get(p.iid)!);
    });
    // After a refresh: a pick locked in before it but never confirmed goes again, once.
    if (msg.phase === "question" && qid) {
      const kept = memoRef.current[qid];
      const inFlight = Array.from(pendingRef.current.values()).some((p) => p.q === qid);
      if (kept && !kept.acked && !inFlight && !resentRef.current.has(qid)) {
        resentRef.current.add(qid);
        void seal(qid, kept.pick).then((res) => {
          if (res === "failed") dropKept(qid, kept.pick);
        });
      }
    }
  };

  const screenNow = (): QuizScreen | null => {
    if (role === "host") {
      const v = quizView(quizRef.current, hereRef.current);
      return { ...v };
    }
    if (!state) return null;
    const b = state.body;
    return {
      game: b.game,
      phase: b.phase,
      question: b.question,
      timer: b.timer ? anchorRoomTimer(b.timer, b.at, state.receivedAt) : null,
      here: b.here,
      answered: b.answered,
      reveal: b.reveal,
      board: b.board,
    };
  };
  // hostVersion re-renders the host when the quiz changes (read through the ref).
  void hostVersion;
  const screen = screenNow();

  const send = useCallback(
    async (pick: number[]): Promise<QuizSendResult> => {
      const s = state?.body;
      const q = s?.question;
      if (role !== "participant" || !s || s.phase !== "question" || !q) return "closed";
      const kept = memoRef.current[q.id];
      // One answer a question: a second send while the first is still sealing is refused too.
      if (kept || sealingRef.current.has(q.id)) return "already";
      if (!isValidPick(q, pick)) return "bad-answer";
      if (s.timer && s.timer.endsAt !== null && state) {
        const endsAt = anchorRoomTimer(s.timer, s.at, state.receivedAt).endsAt ?? Infinity;
        if (Date.now() > endsAt + QUIZ_ROOM_LIMITS.graceMs) return "late";
      }
      const shown = q.kind === "order" ? [...pick] : [...pick].sort((a, b) => a - b);
      setLastRefusal(null);
      setUnconfirmed(false);
      // The memo takes the pick once it's sealed and sent (`seal`), so until
      // then the form stays, and a failed seal shows its reason there.
      sealingRef.current.add(q.id);
      try {
        return await seal(q.id, shown);
      } finally {
        sealingRef.current.delete(q.id);
      }
    },
    [role, seal, state]
  );

  const currentQid = screen?.question?.id ?? null;
  const kept = role === "participant" && currentQid ? memo[currentQid] : undefined;
  const mine: MyQuizAnswer | null = kept
    ? { pick: kept.pick, status: kept.acked ? "locked" : "sending" }
    : null;

  let myResult: MyQuizResult | null = null;
  if (role === "participant" && screen?.phase === "reveal" && screen.question && screen.reveal) {
    const q = screen.question;
    const own = memo[q.id];
    if (own && q.kind !== "poll") {
      const s = scoreAnswer(
        { kind: q.kind, answer: screen.reveal.correct, options: q.options },
        own.pick
      );
      myResult = {
        right: s.right,
        fraction: s.fraction,
        points: screen.game?.speed ? null : s.points,
      };
    }
  }

  const h = quizRef.current;
  return {
    status: core.status,
    endReason: core.endReason,
    role: core.role,
    selfId: core.selfId,
    hostId: core.hostId,
    hostName: core.hostName,
    members: core.members,
    removedIds: core.removedIds,
    joinPath: core.joinPath,
    endsAt: core.endsAt,
    idlePrompt: core.idlePrompt,
    keepOpen: core.keepOpen,
    end: core.end,
    leave,
    extras: core.extras,
    kick,
    screen,
    mine,
    myResult,
    lastRefusal,
    unconfirmed,
    impersonated,
    send,
    start,
    next,
    close,
    reveal,
    skip,
    openBoard,
    finish,
    addSeconds,
    hasNext: role === "host" && hasNextQuestion(h),
    answeredIds: role === "host" ? answeredIdsOf(h) : EMPTY_IDS,
    result,
    runId: role === "host" ? h.gameId : null,
  };
}
