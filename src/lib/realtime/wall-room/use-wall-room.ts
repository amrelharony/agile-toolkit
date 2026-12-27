"use client";

/**
 * Wall rooms: one hook for both ends (built on `use-signed-room.ts`, which
 * holds the keys, the signed states, pinning, kick, end, the idle prompt
 * and the 3-hour limit).
 *
 * Host:
 *  - `openRound(prompt, mode, { build })` puts a prompt on the wall ("live":
 *    posts show as they arrive; "hidden": only a count until `reveal()`;
 *    `build`: people may post "Yes, and…" on a post), and `setOpen`,
 *    `setMode`, `setBuild`, `hide`, `merge` (and `unmerge`, its Undo),
 *    `answer`, `lowerHand`, `lowerAllHands` run it; `setScoring("open")` starts a 25/10 scoring
 *    (no new posts; each person scores five posts) and `setScoring("shown")`
 *    shares the totals;
 *  - each request is checked cheaply (seat, removed, a resend), decrypted
 *    in turn, applied by the rules in `host.ts`, and dropped: who wrote or
 *    upvoted what stays in the host's memory only. Its id goes into the
 *    state's acks (or nacks, with why), so the sender knows;
 *  - `view` is what the host's screen may draw: while a round is hidden
 *    until reveal it has the count and no post text;
 *  - `result()` is what the tool may save: the prompt and each post's text
 *    and votes, no ids, no names.
 *
 * Participant:
 *  - `post(text, re?)`, `withdraw(postId)`, `vote(postId)`, `unvote(postId)`,
 *    `score(postId, value)`, `raiseHand(up)` each seal one request to the
 *    host's key (padded to one size) and send it, re-sending the same sealed
 *    request until the host acknowledges it, three times at most;
 *  - every request carries this tab's secret inside the encryption
 *    (`memo.ts`, kept for the tab's session), which the host ties the member
 *    id to, so nobody else can send under it;
 *  - what it writes lives in this tab's memory only; `mine`, `myVotes` and
 *    `myScores` mark its posts, votes and scores on the wall, and `toScore`
 *    holds the five posts it scores in a 25/10 round (picked once per round
 *    with the tab's secret as the seed, `score.ts`). The pick, the scores and
 *    the keys behind its scores, votes and posts are kept for the tab's
 *    session too, so a refresh mid-round shows the same five, and can still
 *    change a score, take a vote back or take back a post on the wall.
 *
 * Nothing is written anywhere: the tool saves `result()`, and only when the
 * host asks.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { SIGNED_ROOM_VERSION } from "../signed-room";
import { useSignedRoom, type SignedRoom } from "../use-signed-room";
import { shareableText } from "../sanitize";
import type { VisitorIdentity } from "../visitor-rooms";
import type { VoteCrypto } from "../vote-room/crypto";
import {
  WALL_LIMITS,
  WALL_ROOM_EVENTS,
  intentAad,
  isScore,
  lockOf,
  padIntent,
  readIntentEnvelope,
  readSealedIntent,
  readWallState,
  wallControlInput,
  wallStateInput,
  type IntentEnvelope,
  type WallIntent,
  type WallMode,
  type WallPost,
  type WallRefusal,
  type WallRoomTool,
  type WallRoundResult,
  type WallRoundView,
  type WallScoring,
  type WallStateBody,
} from "./protocol";
import {
  applyWallIntent,
  emptyWall,
  hideWallPost,
  hostWallPosts,
  keepPresentHands,
  lowerAllHands as lowerAllHandsIn,
  lowerHand as lowerHandIn,
  markWallAnswered,
  mergeWallPosts,
  openWallRound,
  revealWall,
  setWallBuild,
  setWallMode,
  setWallOpen,
  setWallScoring,
  toWallResult,
  unmergeWallPosts,
  wallView,
  type HostWall,
  type HostWallPost,
  type WallRoundOptions,
} from "./host";
import { emptyMemo, readScoreMemo, tabSecret, writeScoreMemo, type ScoreMemo } from "./memo";
import { postsToScore } from "./score";

/** Participant: the waits before each resend of an unacknowledged request. */
export const WALL_RESEND_DELAYS_MS = [2_000, 4_000, 8_000];

interface WallRoomBaseOptions {
  tool: WallRoomTool;
  code: string;
  identity: VisitorIdentity;
  /** Tests inject a fake. Defaults to WebCrypto (`webVoteCrypto()`); null means none. */
  crypto?: VoteCrypto | null;
}

export interface UseWallRoomHostOptions extends WallRoomBaseOptions {
  role: "host";
  startedAt?: number;
}

export interface UseWallRoomParticipantOptions extends WallRoomBaseOptions {
  role: "participant";
  /** From the join link's `#k=` (`readVoteLinkFragment`). */
  hostFingerprint: string | null;
}

export type UseWallRoomOptions = UseWallRoomHostOptions | UseWallRoomParticipantOptions;

/** The round as a screen draws it. The host's posts carry `hidden`; a participant's never do. */
export interface WallRoundScreen extends Omit<WallRoundView, "posts"> {
  /** Null while the round is hidden until reveal: only `count` may show. */
  posts: (WallPost & { hidden?: boolean })[] | null;
}

export type WallSendResult =
  | "sent"
  | "empty"
  | "too-long"
  | "too-soon"
  | "closed"
  | "not-yours"
  | "failed";

/** One of this tab's own posts. */
export interface MyPost {
  id: string;
  text: string;
  /** "sending" until the host acknowledges it; "refused" (with `why`) or "unconfirmed" if not. */
  status: "sending" | "posted" | "refused" | "unconfirmed" | "withdrawing";
  why?: WallRefusal;
  /**
   * Sent while the host hid the posts: once they show, all at once, the
   * host takes no take-back of it (that would show whose it was).
   */
  together?: boolean;
}

export interface WallRoom extends Pick<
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
  | "kick"
  | "end"
  | "leave"
  | "extras"
> {
  /** The round on the wall, or null before the host opens one. */
  round: WallRoundScreen | null;
  /** Members with a raised hand, oldest first, with their names. */
  hands: { id: string; name: string }[];
  // Participant
  /** This tab's posts this round, newest last (after a refresh, those on the wall). */
  mine: MyPost[];
  /** Posts this tab upvoted this round. */
  myVotes: ReadonlySet<string>;
  /** This tab's hand is up. */
  handUp: boolean;
  /** The last request the host refused, and why (shown once, then cleared by the next send). */
  lastRefusal: WallRefusal | null;
  /** 25/10: this tab's scores this round, post id → 1 to 5 (in memory only). */
  myScores: ReadonlyMap<string, number>;
  /** 25/10: the posts this tab scores this round (picked once, when scoring opens). */
  toScore: readonly string[];
  /** Post, or with `re`, post "Yes, and…" on that post (a brainwriting round). */
  post: (text: string, re?: string) => Promise<WallSendResult>;
  withdraw: (postId: string) => Promise<WallSendResult>;
  vote: (postId: string) => Promise<WallSendResult>;
  unvote: (postId: string) => Promise<WallSendResult>;
  /** 25/10: score a post 1 to 5, or change the score. */
  score: (postId: string, value: number) => Promise<WallSendResult>;
  raiseHand: (up: boolean) => Promise<WallSendResult>;
  // Host
  openRound: (prompt: string, mode: WallMode, options?: WallRoundOptions) => boolean;
  setOpen: (open: boolean) => void;
  setMode: (mode: WallMode) => void;
  /** Brainwriting on or off. */
  setBuild: (build: boolean) => void;
  /** 25/10: "open" starts the scoring, "shown" shares the totals (forward only). */
  setScoring: (scoring: WallScoring) => void;
  reveal: () => void;
  hide: (postId: string, hidden: boolean) => void;
  merge: (fromId: string, intoId: string) => void;
  /**
   * Put a merged post back on its own (the Undo of `merge`): its votes and
   * the posts merged into it go back with it, and what happened since stays.
   * Does nothing once it can't (taken back, merged on into a third post, the
   * round scored or new, the room ended). Returns whether it put the post
   * back, so the Undo can say what happened.
   */
  unmerge: (fromId: string) => boolean;
  /** Mark a question answered, or not. */
  answer: (postId: string, answered: boolean) => void;
  lowerHand: (id: string) => void;
  lowerAllHands: () => void;
  /** Host: the round as the tool may save it, now (no ids, no names), or null. */
  result: () => WallRoundResult | null;
}

interface PendingIntent {
  iid: string;
  envelope: IntentEnvelope;
  intent: WallIntent;
  resends: number;
  /** A score's value before this request (null: none), to put back if it's refused. */
  prevScore?: number | null;
}

interface MyScore {
  value: number;
  key: string;
  round: string;
}

interface MyEntry {
  post: MyPost;
  key: string;
  round: string;
}

function hostScreen(wall: HostWall): WallRoundScreen | null {
  const view = wallView(wall).round;
  if (!view) return null;
  const posts: HostWallPost[] | null = hostWallPosts(wall);
  return { ...view, posts };
}

export function useWallRoom(opts: UseWallRoomOptions): WallRoom {
  const { tool, role } = opts;
  const selfId = opts.identity.id;

  // Host.
  const wallRef = useRef<HostWall>(emptyWall());
  const acksRef = useRef<string[]>([]);
  const nacksRef = useRef<{ iid: string; why: WallRefusal }[]>([]);
  const [hostView, setHostView] = useState<{ round: WallRoundScreen | null; hands: string[] }>({
    round: null,
    hands: [],
  });
  // Participant.
  const [view, setView] = useState<{ round: WallRoundView | null; hands: string[] }>({
    round: null,
    hands: [],
  });
  const [mineMap, setMineMap] = useState<Map<string, MyEntry>>(new Map());
  const [votes, setVotes] = useState<Map<string, { key: string; round: string }>>(new Map());
  const [scores, setScores] = useState<Map<string, MyScore>>(new Map());
  const [scorePick, setScorePick] = useState<{ round: string; ids: string[] } | null>(null);
  const scorePickRef = useRef<{ round: string; ids: string[] } | null>(null);
  const [lastRefusal, setLastRefusal] = useState<WallRefusal | null>(null);
  const mineRef = useRef(mineMap);
  mineRef.current = mineMap;
  const votesRef = useRef(votes);
  votesRef.current = votes;
  const scoresRef = useRef(scores);
  scoresRef.current = scores;
  const pendingRef = useRef<Map<string, PendingIntent>>(new Map());
  const resendTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastPostRef = useRef(0);
  const roundIdRef = useRef<string | null>(null);
  // This tab's secret (made on first send) and its memo of the round, both kept for
  // the tab's session (`memo.ts`).
  const secretRef = useRef<string | null>(null);
  const tabSecretNow = useCallback(() => {
    if (secretRef.current === null) {
      secretRef.current = tabSecret(opts.code, selfId, () => nanoid(21));
    }
    return secretRef.current;
  }, [opts.code, selfId]);
  const memoRef = useRef<ScoreMemo | null | undefined>(undefined);
  /** The memo for `round` (a fresh one when the stored one is for another round). */
  const memoFor = useCallback(
    (round: string): ScoreMemo => {
      if (memoRef.current === undefined) memoRef.current = readScoreMemo(opts.code, selfId);
      if (memoRef.current?.round !== round) memoRef.current = emptyMemo(round);
      return memoRef.current;
    },
    [opts.code, selfId]
  );
  const saveMemo = useCallback(() => {
    if (memoRef.current) writeScoreMemo(opts.code, selfId, memoRef.current);
  }, [opts.code, selfId]);
  // Set below, once the handlers it calls exist; the core calls it only after render.
  const onStateRef = useRef<(msg: WallStateBody) => void>(() => {});

  const core = useSignedRoom<WallStateBody>({
    tool,
    code: opts.code,
    identity: opts.identity,
    role,
    hostFingerprint: opts.role === "participant" ? opts.hostFingerprint : null,
    startedAt: opts.role === "host" ? opts.startedAt : undefined,
    crypto: opts.crypto,
    events: WALL_ROOM_EVENTS,
    stateInput: wallStateInput,
    controlInput: wallControlInput,
    readState: (raw) => readWallState(raw, tool),
    maxStateChars: WALL_LIMITS.maxStateChars,
    stateThrottleMs: WALL_LIMITS.stateThrottleMs,
    buildBody: () => {
      const v = wallView(wallRef.current);
      return {
        round: v.round,
        hands: v.hands,
        acks: acksRef.current.slice(-WALL_LIMITS.maxAcks),
        nacks: nacksRef.current.slice(-WALL_LIMITS.maxNacks),
      };
    },
    onState: (msg) => onStateRef.current(msg),
    tooBigMessage: "The wall is too big to share live. Hide or merge some posts.",
  });
  const { room, activeRef, scheduleState, touch, admitted, removedRef, keysRef, pinnedRef } = core;
  const cryptoImpl = core.crypto;
  const { subscribeToEvent, broadcast } = room;

  // ── Host ─────────────────────────────────────────────────────────

  const publishHost = useCallback(() => {
    const wall = wallRef.current;
    setHostView({ round: hostScreen(wall), hands: wall.hands.map((h) => h.id) });
  }, []);

  const changeWall = useCallback(
    (next: HostWall) => {
      if (next === wallRef.current) return;
      wallRef.current = next;
      publishHost();
      touch();
      scheduleState();
    },
    [publishHost, scheduleState, touch]
  );

  const answer = useCallback((iid: string, why: WallRefusal | null) => {
    if (why === null) {
      acksRef.current = [...acksRef.current.filter((x) => x !== iid), iid].slice(
        -WALL_LIMITS.maxAcks
      );
    } else {
      nacksRef.current = [...nacksRef.current.filter((x) => x.iid !== iid), { iid, why }].slice(
        -WALL_LIMITS.maxNacks
      );
    }
  }, []);

  // Requests are opened one after another, in the order they arrived.
  const openQueueRef = useRef<Promise<void>>(Promise.resolve());
  const waitingRef = useRef(0);

  useEffect(() => {
    if (role !== "host") return;
    return subscribeToEvent(WALL_ROOM_EVENTS.intent, (raw) => {
      if (!activeRef.current || !cryptoImpl) return;
      const env = readIntentEnvelope(raw);
      if (!env || env.by === selfId) return;
      // Cheap checks first, so a flood costs no decryption.
      if (removedRef.current.has(env.by) || !admitted().has(env.by)) return;
      const key = `${env.by}:${env.iid}`;
      if (wallRef.current.recent.includes(key)) {
        scheduleState(); // a resend whose answer went missing
        return;
      }
      if (waitingRef.current >= WALL_LIMITS.maxPostsPerRound) return;
      waitingRef.current += 1;
      openQueueRef.current = openQueueRef.current
        .then(async () => {
          const keys = keysRef.current;
          if (!keys || !activeRef.current) return;
          const plain = await cryptoImpl.open(keys, env, intentAad(env.by, env.iid));
          if (plain === null || !activeRef.current) return;
          const sealed = readSealedIntent(plain);
          if (!sealed) return;
          const res = applyWallIntent(wallRef.current, env.by, env.iid, sealed.intent, {
            admitted: admitted(),
            removed: removedRef.current,
            now: Date.now(),
            secret: sealed.secret,
          });
          if (!res.ok && "duplicate" in res) {
            scheduleState();
            return;
          }
          answer(env.iid, res.ok ? null : res.why);
          wallRef.current = res.wall;
          publishHost();
          if (res.ok) touch();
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

  // People who left take their raised hand with them.
  useEffect(() => {
    if (role !== "host") return;
    const present = new Set(room.members.map((m) => m.id));
    present.add(selfId);
    const next = keepPresentHands(wallRef.current, present);
    if (next !== wallRef.current) {
      wallRef.current = next;
      publishHost();
      scheduleState();
    }
  }, [room.members, role, selfId, publishHost, scheduleState]);

  const openRound = useCallback(
    (prompt: string, mode: WallMode, options?: WallRoundOptions) => {
      if (role !== "host" || !activeRef.current) return false;
      const next = openWallRound(wallRef.current, nanoid(12), prompt, mode, options);
      if (!next) return false;
      acksRef.current = [];
      nacksRef.current = [];
      changeWall(next);
      return true;
    },
    [activeRef, changeWall, role]
  );

  /** Host: change the wall by `f`. Whether it changed anything. */
  const hostOnly = useCallback(
    (f: (w: HostWall) => HostWall): boolean => {
      if (role !== "host" || !activeRef.current) return false;
      const next = f(wallRef.current);
      if (next === wallRef.current) return false;
      changeWall(next);
      return true;
    },
    [activeRef, changeWall, role]
  );

  const setOpen = useCallback((open: boolean) => hostOnly((w) => setWallOpen(w, open)), [hostOnly]);
  const setMode = useCallback(
    (mode: WallMode) => hostOnly((w) => setWallMode(w, mode)),
    [hostOnly]
  );
  const reveal = useCallback(() => hostOnly(revealWall), [hostOnly]);
  const hide = useCallback(
    (postId: string, hidden: boolean) => hostOnly((w) => hideWallPost(w, postId, hidden)),
    [hostOnly]
  );
  const merge = useCallback(
    (fromId: string, intoId: string) => hostOnly((w) => mergeWallPosts(w, fromId, intoId)),
    [hostOnly]
  );
  const unmerge = useCallback(
    (fromId: string) => hostOnly((w) => unmergeWallPosts(w, fromId)),
    [hostOnly]
  );
  const setBuild = useCallback(
    (build: boolean) => hostOnly((w) => setWallBuild(w, build)),
    [hostOnly]
  );
  const setScoring = useCallback(
    (scoring: WallScoring) => hostOnly((w) => setWallScoring(w, scoring)),
    [hostOnly]
  );
  const markAnswered = useCallback(
    (postId: string, answered: boolean) => hostOnly((w) => markWallAnswered(w, postId, answered)),
    [hostOnly]
  );
  const lowerHand = useCallback((id: string) => hostOnly((w) => lowerHandIn(w, id)), [hostOnly]);
  const lowerAllHands = useCallback(() => hostOnly(lowerAllHandsIn), [hostOnly]);

  const result = useCallback(
    () => (role === "host" ? toWallResult(wallRef.current, tool, new Date().toISOString()) : null),
    [role, tool]
  );

  // ── Participant ──────────────────────────────────────────────────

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

  const setMine = useCallback((pid: string, change: (e: MyEntry) => MyEntry | null) => {
    setMineMap((prev) => {
      const e = prev.get(pid);
      if (!e) return prev;
      const next = new Map(prev);
      const changed = change(e);
      if (changed) next.set(pid, changed);
      else next.delete(pid);
      return next;
    });
  }, []);

  /** Take this tab's upvote on a post (or its own post) out of the memo, once that is over. */
  const forget = useCallback(
    (kind: "votes" | "posts", round: string, pid: string) => {
      const memo = memoRef.current;
      if (memo?.round !== round || !memo[kind][pid]) return;
      delete memo[kind][pid];
      saveMemo();
    },
    [saveMemo]
  );

  /** A request this tab sent was answered (or never will be): settle what it was about. */
  const settle = useCallback(
    (p: PendingIntent, outcome: "acked" | WallRefusal | "unconfirmed") => {
      pendingRef.current.delete(p.iid);
      clearResend(p.iid);
      const i = p.intent;
      if (outcome !== "acked" && outcome !== "unconfirmed") setLastRefusal(outcome);
      switch (i.t) {
        case "post":
          setMine(i.pid, (e) => ({
            ...e,
            post: {
              ...e.post,
              status:
                outcome === "acked"
                  ? "posted"
                  : outcome === "unconfirmed"
                    ? "unconfirmed"
                    : "refused",
              why: outcome === "acked" || outcome === "unconfirmed" ? undefined : outcome,
            },
          }));
          break;
        case "withdraw":
          if (outcome === "acked" || outcome === "gone") {
            setMine(i.pid, () => null);
            forget("posts", i.r, i.pid);
          } else setMine(i.pid, (e) => ({ ...e, post: { ...e.post, status: "posted" } }));
          break;
        case "vote": {
          // "already": the host has this member's vote (from before a refresh): it stands.
          if (outcome === "acked" || outcome === "already") {
            const memo = memoRef.current;
            const kept = memo?.round === i.r ? memo.votes[i.pid] : undefined;
            if (kept && !kept.counted && lockOf(kept.key) === i.lock) {
              kept.counted = true;
              saveMemo();
            }
            break;
          }
          setVotes((prev) => {
            if (!prev.has(i.pid)) return prev;
            const next = new Map(prev);
            next.delete(i.pid);
            return next;
          });
          // Never confirmed: the host may have it, so the next try goes with the same key.
          if (outcome !== "unconfirmed") forget("votes", i.r, i.pid);
          break;
        }
        case "unvote":
          // Taken back, or its post is gone: nothing left to take back.
          if (outcome === "acked" || outcome === "gone") {
            // (Unless it was upvoted again meanwhile: that key is the newer vote's.)
            if (!votesRef.current.has(i.pid)) forget("votes", i.r, i.pid);
            break;
          }
          // Refused or never confirmed: the vote stands, so the button says so again.
          if (roundIdRef.current !== i.r) break;
          setVotes((prev) =>
            prev.has(i.pid) ? prev : new Map(prev).set(i.pid, { key: i.key, round: i.r })
          );
          break;
        case "score": {
          // Refused (or never confirmed): the score goes back to what it was.
          if (outcome === "acked") break;
          const before = p.prevScore ?? null;
          const memo = memoRef.current;
          const kept = memo?.round === i.r ? memo.scores[i.pid] : undefined;
          if (memo && kept && kept.value === i.value) {
            if (before === null) delete memo.scores[i.pid];
            else memo.scores[i.pid] = { ...kept, value: before };
            saveMemo();
          }
          setScores((prev) => {
            const now = prev.get(i.pid);
            if (!now || now.value !== i.value) return prev;
            const next = new Map(prev);
            if (before === null) next.delete(i.pid);
            else next.set(i.pid, { ...now, value: before });
            return next;
          });
          break;
        }
        case "hand":
          break;
      }
    },
    [clearResend, forget, saveMemo, setMine]
  );

  const scheduleResend = useCallback(
    (p: PendingIntent) => {
      clearResend(p.iid);
      const wait = WALL_RESEND_DELAYS_MS[p.resends];
      if (wait === undefined) return;
      resendTimersRef.current.set(
        p.iid,
        setTimeout(() => {
          resendTimersRef.current.delete(p.iid);
          const now = pendingRef.current.get(p.iid);
          if (!now || !activeRef.current) return;
          if (now.resends >= WALL_RESEND_DELAYS_MS.length - 1) {
            settle(now, "unconfirmed");
            return;
          }
          broadcast(WALL_ROOM_EVENTS.intent, now.envelope);
          now.resends += 1;
          scheduleResend(now);
        }, wait)
      );
    },
    [activeRef, broadcast, clearResend, settle]
  );

  onStateRef.current = (msg) => {
    setView({ round: msg.round, hands: msg.hands });
    // A new round: last round's own posts and votes no longer apply.
    if (msg.round?.id !== roundIdRef.current) {
      roundIdRef.current = msg.round?.id ?? null;
      setMineMap((prev) => {
        const next = new Map(Array.from(prev).filter(([, e]) => e.round === msg.round?.id));
        return next.size === prev.size ? prev : next;
      });
      // The round this tab was in before a refresh: its upvotes are still its own.
      const kept = role === "participant" && msg.round ? memoFor(msg.round.id) : null;
      setVotes((prev) => {
        const next = new Map(Array.from(prev).filter(([, v]) => v.round === msg.round?.id));
        for (const [pid, v] of Object.entries(kept?.votes ?? {})) {
          // One the host never confirmed isn't shown as cast: it may not have arrived.
          if (v.counted && !next.has(pid)) next.set(pid, { key: v.key, round: kept!.round });
        }
        return next.size === 0 && prev.size === 0 ? prev : next;
      });
      setScores((prev) => {
        const next = new Map(Array.from(prev).filter(([, v]) => v.round === msg.round?.id));
        return next.size === prev.size ? prev : next;
      });
    }
    // This tab's own posts from before a refresh, as soon as the wall shows
    // them (their text comes from there: the tab keeps only the keys).
    if (role === "participant" && msg.round?.posts) {
      const { id: round, posts } = msg.round;
      const kept = memoFor(round).posts;
      const back = posts.filter((p) => kept[p.id] && !mineRef.current.has(p.id));
      if (back.length > 0) {
        setMineMap((prev) => {
          const next = new Map(prev);
          for (const { id, text } of back) {
            const { key, together } = kept[id];
            const post: MyPost = { id, text, status: "posted", ...(together ? { together } : {}) };
            if (!next.has(id)) next.set(id, { post, key, round });
          }
          return next;
        });
      }
    }
    // 25/10: the five posts to score are picked once, when scoring opens
    // (or come back from this tab's memo after a refresh, with its scores).
    const r = msg.round;
    if (
      role === "participant" &&
      r?.scoring === "open" &&
      r.posts &&
      scorePickRef.current?.round !== r.id
    ) {
      const memo = memoFor(r.id);
      if (!memo.pick) {
        memo.pick = postsToScore(r.posts, {
          roundId: r.id,
          selfId,
          seed: tabSecretNow(),
          mine: new Set([...Array.from(mineRef.current.keys()), ...memo.mine]),
        });
        saveMemo();
      }
      const pick = { round: r.id, ids: memo.pick };
      scorePickRef.current = pick;
      setScorePick(pick);
      const restored = Object.entries(memo.scores).filter(([pid]) => !scoresRef.current.has(pid));
      if (restored.length > 0) {
        setScores((prev) => {
          const next = new Map(prev);
          for (const [pid, s] of restored) {
            if (!next.has(pid)) next.set(pid, { value: s.value, key: s.key, round: r.id });
          }
          return next;
        });
      }
    }
    const acks = new Set(msg.acks);
    const nacks = new Map(msg.nacks.map((n) => [n.iid, n.why]));
    pendingRef.current.forEach((p) => {
      if (acks.has(p.iid)) settle(p, "acked");
      else if (nacks.has(p.iid)) settle(p, nacks.get(p.iid)!);
    });
  };

  /** Seal `intent` to the pinned host and send it. */
  const send = useCallback(
    async (
      intent: WallIntent,
      prevScore?: number | null
    ): Promise<"sent" | "failed" | "closed"> => {
      const pinned = pinnedRef.current;
      if (role !== "participant" || !activeRef.current || !pinned || !cryptoImpl) return "closed";
      const plain = padIntent(intent, tabSecretNow());
      if (plain === null) return "failed";
      const iid = nanoid(12);
      let sealed: { epk: string; iv: string; ct: string };
      try {
        sealed = await cryptoImpl.seal(pinned.ecdh, intentAad(selfId, iid), plain);
      } catch {
        return "failed";
      }
      if (!activeRef.current || pinnedRef.current?.ecdh !== pinned.ecdh) return "closed";
      const envelope: IntentEnvelope = { v: SIGNED_ROOM_VERSION, by: selfId, iid, ...sealed };
      const pending: PendingIntent = { iid, envelope, intent, resends: 0 };
      if (intent.t === "score") pending.prevScore = prevScore ?? null;
      pendingRef.current.set(iid, pending);
      setLastRefusal(null);
      broadcast(WALL_ROOM_EVENTS.intent, envelope);
      scheduleResend(pending);
      return "sent";
    },
    [activeRef, broadcast, cryptoImpl, pinnedRef, role, scheduleResend, selfId, tabSecretNow]
  );

  const currentRound = useCallback((): WallRoundView | null => {
    const r = view.round;
    return r && r.id === roundIdRef.current ? r : null;
  }, [view.round]);

  const post = useCallback(
    async (text: string, re?: string): Promise<WallSendResult> => {
      const r = currentRound();
      if (!r || !r.open) return "closed";
      // "Yes, and…" only in a brainwriting round, on a post on the wall.
      if (re !== undefined && (!r.build || !r.posts?.some((p) => p.id === re))) return "closed";
      // The person's own words: hidden direction marks (common in copied Arabic)
      // are taken out, not refused, and don't count toward the length.
      const clean = shareableText(text, WALL_LIMITS.maxRawPostChars);
      if (clean === "") return "empty";
      if (clean.length > WALL_LIMITS.maxPostChars) return "too-long";
      if (Date.now() - lastPostRef.current < WALL_LIMITS.postIntervalMs) return "too-soon";
      const pid = nanoid(12);
      const key = nanoid(21);
      const res = await send({
        t: "post",
        r: r.id,
        pid,
        text: clean,
        lock: lockOf(key),
        ...(re !== undefined ? { re } : {}),
      });
      if (res !== "sent") return res;
      lastPostRef.current = Date.now();
      // Remembered for the tab's session: after a refresh this post can still
      // be taken back, and stays out of the five to score in a 25/10 round.
      const memo = memoFor(r.id);
      if (memo.mine.length < WALL_LIMITS.maxPostsPerMember) {
        memo.mine.push(pid);
        memo.posts[pid] = r.posts === null ? { key, together: true } : { key };
        saveMemo();
      }
      setMineMap((prev) =>
        new Map(prev).set(pid, {
          post: {
            id: pid,
            text: clean,
            status: "sending",
            ...(r.posts === null ? { together: true } : {}),
          },
          key,
          round: r.id,
        })
      );
      return "sent";
    },
    [currentRound, memoFor, saveMemo, send]
  );

  const withdraw = useCallback(
    async (postId: string): Promise<WallSendResult> => {
      const e = mineRef.current.get(postId);
      if (!e) return "not-yours";
      // Shown with the others: the host refuses it, so don't ask.
      if (e.post.together && currentRound()?.posts) return "closed";
      const res = await send({ t: "withdraw", r: e.round, pid: postId, key: e.key });
      if (res !== "sent") return res;
      setMine(postId, (x) => ({ ...x, post: { ...x.post, status: "withdrawing" } }));
      return "sent";
    },
    [currentRound, send, setMine]
  );

  const vote = useCallback(
    async (postId: string): Promise<WallSendResult> => {
      const r = currentRound();
      if (!r || !r.open || !r.posts) return "closed";
      if (mineRef.current.has(postId)) return "not-yours";
      if (votesRef.current.has(postId)) return "sent";
      // The key of a vote the host never confirmed goes again: if it did arrive,
      // it is this one, and can still be taken back. Never one being taken back.
      const kept = memoFor(r.id).votes[postId];
      const undoing = Array.from(pendingRef.current.values()).some(
        ({ intent: i }) => i.t === "unvote" && i.pid === postId
      );
      const key = kept && !kept.counted && !undoing ? kept.key : nanoid(21);
      const res = await send({ t: "vote", r: r.id, pid: postId, lock: lockOf(key) });
      if (res !== "sent") return res;
      memoFor(r.id).votes[postId] = { key };
      saveMemo();
      setVotes((prev) => new Map(prev).set(postId, { key, round: r.id }));
      return "sent";
    },
    [currentRound, memoFor, saveMemo, send]
  );

  const unvote = useCallback(
    async (postId: string): Promise<WallSendResult> => {
      const v = votesRef.current.get(postId);
      if (!v) return "not-yours";
      const res = await send({ t: "unvote", r: v.round, pid: postId, key: v.key });
      if (res !== "sent") return res;
      setVotes((prev) => {
        const next = new Map(prev);
        next.delete(postId);
        return next;
      });
      return "sent";
    },
    [send]
  );

  const score = useCallback(
    async (postId: string, value: number): Promise<WallSendResult> => {
      const r = currentRound();
      if (!r || r.scoring !== "open" || !r.posts?.some((p) => p.id === postId)) return "closed";
      if (!isScore(value)) return "failed";
      if (mineRef.current.has(postId)) return "not-yours";
      const had = scoresRef.current.get(postId);
      if (had && had.round === r.id && had.value === value) return "sent";
      const given = had && had.round === r.id ? had : null;
      const key = given?.key ?? nanoid(21);
      const res = await send(
        {
          t: "score",
          r: r.id,
          pid: postId,
          value,
          lock: lockOf(key),
          ...(given ? { key } : {}),
        },
        given?.value ?? null
      );
      if (res !== "sent") return res;
      memoFor(r.id).scores[postId] = { value, key };
      saveMemo();
      setScores((prev) => new Map(prev).set(postId, { value, key, round: r.id }));
      return "sent";
    },
    [currentRound, memoFor, saveMemo, send]
  );

  const raiseHand = useCallback(
    async (up: boolean): Promise<WallSendResult> => send({ t: "hand", up }),
    [send]
  );

  // ── What both ends render ────────────────────────────────────────

  const shown = role === "host" ? hostView : { round: view.round, hands: view.hands };
  const nameOf = (id: string) =>
    id === selfId ? opts.identity.name : (room.members.find((m) => m.id === id)?.name ?? null);
  const hands = shown.hands
    .map((id) => ({ id, name: nameOf(id) }))
    .filter((h): h is { id: string; name: string } => h.name !== null);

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
    kick: core.kick,
    end: core.end,
    leave: core.leave,
    extras: core.extras,
    round: shown.round,
    hands,
    mine: Array.from(mineMap.values()).map((e) => e.post),
    myVotes: new Set(votes.keys()),
    handUp: shown.hands.includes(selfId),
    lastRefusal,
    myScores: new Map(Array.from(scores).map(([id, s]) => [id, s.value])),
    toScore: scorePick && scorePick.round === shown.round?.id ? scorePick.ids : [],
    post,
    withdraw,
    vote,
    unvote,
    score,
    raiseHand,
    openRound,
    setOpen,
    setMode,
    setBuild,
    setScoring,
    reveal,
    hide,
    merge,
    unmerge,
    answer: markAnswered,
    lowerHand,
    lowerAllHands,
    result,
  };
}
