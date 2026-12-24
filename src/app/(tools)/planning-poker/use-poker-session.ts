"use client";

/**
 * Realtime sync for a Planning Poker session.
 *
 * Protocol: every local `setSession` broadcasts the full Session on
 * `poker:state`. Every received `poker:state` whose body validates is
 * applied to local state. Full-state sync — poker sessions are small
 * and the semantics (vote, reveal, advance) are inherently convergent.
 *
 * Late-joining peers: the host re-broadcasts the current session every
 * 5 s as a keepalive. A guest joining mid-session picks it up within
 * one heartbeat (same recovery model as canvas's `whiteboard:heartbeat`).
 *
 * Visitor live rooms (`opts.visitor`, `visitor:planning-poker:<code>`)
 * change four things, and nothing else:
 * - the host sends the session 500 ms after someone new appears in
 *   presence, plus a 30 s keepalive, instead of the 5 s heartbeat;
 * - the host checks each payload's size first and shows a toast rather
 *   than sending one that's too big;
 * - receivers also run `isVisitorRoomSession` (this room's code, at most
 *   20 participants, visitor ids, no control or bidi characters), and the
 *   host ignores senders it removed or that are past the member cap;
 * - the host can remove someone (`kick`), every client leaves after the
 *   3-hour hard TTL, and the host is asked to keep the room open after
 *   30 minutes with no activity.
 *
 * When the host's connection drops for more than 10 s, the earliest-joined
 * person left hosts in their place. The room stays the original host's
 * (`founder`): once they are back in presence, whoever hosted meanwhile hands
 * them the session as it is now (`handover`) and goes back to voting. A host
 * who reconnects therefore waits a moment before sending its own copy, and
 * makes one session of the two (`host-return.ts`), so nothing either side did
 * is lost. Everyone keeps what the room had until the host's copy holds it,
 * and hands it over if it doesn't. Two stand-ins who meet (the first one's
 * connection dropped as well) settle it like an election: the one who has
 * been here longest stays host.
 *
 * The hook deliberately doesn't use `useRoom`'s built-in `state` /
 * `setState` channel — that path was designed for tools that have an
 * initial state at mount and broadcast on every change. The poker
 * session is constructed on the fly when the host clicks "Start" in
 * the lobby; trying to thread a freshly-built initial state into
 * `useRoom`'s state-sync requires a setTimeout dance. Direct event
 * broadcast keeps the lifecycle explicit.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRoom } from "@/lib/realtime/use-room";
import { isWithinJsonSize } from "@/lib/realtime/sanitize";
import {
  VISITOR_LIMITS,
  isVisitorMemberId,
  type VisitorIdentity,
} from "@/lib/realtime/visitor-rooms";
import type { RoomExtrasPort } from "@/lib/realtime/use-room-extras";
import { toast } from "@/lib/utils/toast";
import { isValidSession, type Session } from "./types";
import {
  mergePokerState,
  clampCurrentStoryIdx,
  preserveHostOnlyFields,
  redactVotesForBroadcast,
  REDACTED_VOTE,
  electNewHost,
  hostMissesOwnVote,
  withoutUnknownVotes,
} from "./merge";
import { addFromRoom, missingFrom, takeBackRoom } from "./host-return";
import { removePlayer } from "./players";
import { isVisitorRoomSession, toVisitorWire } from "./visitor-session";

const HEARTBEAT_MS = 5_000;
const HOST_MIGRATION_DELAY_MS = 10_000;
/** A host whose connection was down waits this long for the room's copy before sending its own. */
const HAND_BACK_WAIT_MS = 3_000;
/** A hand-over goes out again after this long without an answer, this many times in all. */
const HAND_BACK_RETRY_MS = 4_000;
const HAND_BACK_TRIES = 3;
/** Visitor rooms: someone still without a session asks for it this often. */
const ASK_SESSION_MS = 4_000;
/** Visitor rooms: a burst of joins within this window costs one snapshot. */
const JOIN_SNAPSHOT_DEBOUNCE_MS = 500;
/** Visitor rooms: how long the idle prompt waits before the room ends. */
export const IDLE_GRACE_MS = VISITOR_LIMITS.idleGraceMs;
/** Removed members remembered per room; the oldest is forgotten past this. */
const MAX_BLOCKED = 256;

/** What the room held when its host came back, kept until the host's copy holds it too. */
interface OwedSession {
  to: { id: string; name: string };
  session: Session;
  /** This client hosted meanwhile (it answers for the hand-over first). */
  hosted: boolean;
  tries: number;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Why a visitor-room client stopped using the room by itself. */
export type VisitorLeaveReason =
  /** This client (the host) ended the room. */
  | "ended"
  /** The host ended the room for everyone. */
  | "host-ended"
  /** The host removed this client. */
  | "kicked"
  /** The 3-hour hard TTL ran out. */
  | "expired"
  /** The host didn't answer the idle prompt. */
  | "idle";

export interface PokerSessionOptions {
  /**
   * Join the visitor live room `visitor:planning-poker:<roomCode>` instead
   * of an owner/guest room. Needs `identity` and the feature flag; see
   * `useRoom`'s `visitor` option.
   */
  visitor?: boolean;
  /** This tab's identity in the room, from `saveVisitorIdentity`. */
  identity?: VisitorIdentity;
}

export interface PokerSessionHook {
  /** Live session state. Null before the host starts a session OR
   *  before a guest receives the first state-sync. */
  session: Session | null;
  /** Replace the session locally AND broadcast to peers. When the local
   *  participant is not the effective host, host-only fields are
   *  preserved from `prev` (the broadcast layer enforces the model). */
  setSession: (updater: Session | ((prev: Session | null) => Session | null)) => void;
  /** True when the realtime channel is connected. */
  isConnected: boolean;
  /** True when Supabase realtime is unavailable. */
  isLocalOnly: boolean;
  /** Stable per-peer id (localStorage-backed via useRoom). */
  userId: string;
  /** Effective host flag — true if the caller passed `isHost=true` OR
   *  if we got promoted via host migration after the original host
   *  disconnected. Callers should pass this to SessionScreen's `isHost`
   *  prop so the UI updates after promotion. */
  isHost: boolean;
  /** Broadcast a "host is leaving" signal so guests can render an
   *  affordance immediately rather than waiting for heartbeat silence. */
  broadcastSessionEnded: () => void;
  /** Subscribe to the host's "leaving" signal. */
  subscribeToSessionEnded: (handler: () => void) => () => void;
  /** People in the room now, this client included (at most 20 in a visitor room). */
  memberCount: number;
  /** Visitor rooms: the room already had 20 people, so this client left. */
  roomFull: boolean;
  /**
   * Visitor rooms: why this client left the room by itself. Null while it's
   * in the room, before it joins, and always for owner and guest rooms.
   * Resets when the caller passes another room code.
   */
  leftReason: VisitorLeaveReason | null;
  /**
   * Host of a visitor room: take `id`'s seat away, ignore anything they
   * send from now on, and tell them to leave. Soft: someone hostile can
   * come back under a new id. No-op anywhere else.
   */
  kick: (id: string) => void;
  /**
   * Visitor rooms: end the room (the host tells everyone first) and leave
   * it. The session stays in local state. No-op for owner and guest rooms.
   */
  endRoom: () => void;
  /**
   * Host of a visitor room: nothing has happened for
   * `VISITOR_LIMITS.idleMs`. The room ends `IDLE_GRACE_MS` later unless
   * `keepRoomOpen` is called (any change to the session also counts).
   */
  idleWarning: boolean;
  keepRoomOpen: () => void;
  /**
   * Visitor rooms: the port for the room's countdown and reactions
   * (`useRoomExtras`). Null for owner and guest rooms and outside a room.
   */
  extras: RoomExtrasPort | null;
}

/** A member id from the wire, or null. */
function memberIdOf(raw: unknown, visitor: boolean): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 64) return null;
  return visitor && !isVisitorMemberId(raw) ? null : raw;
}

export function usePokerSession(
  roomCode: string | null,
  isHost: boolean,
  opts: PokerSessionOptions = {}
): PokerSessionHook {
  const visitor = opts.visitor === true;
  const [session, setLocalSession] = useState<Session | null>(null);
  const [promoted, setPromoted] = useState(false);
  const [leftReason, setLeftReason] = useState<VisitorLeaveReason | null>(null);
  const [idleWarning, setIdleWarning] = useState(false);
  const effectiveIsHost = isHost || promoted;
  // A visitor-room client that was removed, timed out or saw the room end
  // stops using the room on its own, whatever the caller still passes.
  const liveRoomCode = visitor && leftReason !== null ? null : roomCode;

  const room = useRoom<unknown>("planning-poker", liveRoomCode, null, {
    validateState: (_raw): _raw is unknown => false,
    visitor,
    identity: visitor ? opts.identity : undefined,
  });

  // Stash the latest room in a ref so the effects don't have to depend
  // on `room` itself. useRoom returns a fresh object every render, so
  // putting `room` in a dep array would tear down and re-create the
  // subscription + interval on every parent re-render — the heartbeat
  // would be cleared before its 5 s elapses and never fire. Mirrors the
  // pattern in `src/lib/whiteboard/use-canvas-room.ts:247-253`.
  const roomRef = useRef(room);
  roomRef.current = room;

  // sessionRef is read by the heartbeat interval without re-creating
  // the effect on every state change.
  const sessionRef = useRef<Session | null>(session);
  sessionRef.current = session;

  const effectiveIsHostRef = useRef(effectiveIsHost);
  effectiveIsHostRef.current = effectiveIsHost;

  const visitorRef = useRef(visitor);
  visitorRef.current = visitor;
  const roomCodeRef = useRef(roomCode);
  roomCodeRef.current = roomCode;

  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  const trustedHostIdRef = useRef<string | null>(null);
  const electedHostIdRef = useRef<string | null>(null);
  // Tracks the wall-clock time the trusted host was first noticed
  // absent from presence. The migration timer fires at +10s from this
  // anchor, not from "current effect run" — otherwise an unrelated
  // member change (a guest joining) restarts the clock.
  const hostAbsentSinceRef = useRef<number | null>(null);

  // The host's last copy lacked this client's card: send its row again.
  const resendOwnRowRef = useRef(false);
  // This client or its host was out of the room, so the host may have missed
  // a card played or changed meanwhile.
  const mayHaveMissedRef = useRef(false);

  // Whose room it is: the first host this client knew, or the one a stand-in
  // named. Null for that person's own tab (`isHost` says it).
  const founderIdRef = useRef<string | null>(null);
  // Hosts this client followed before the present one: a late hand-over from
  // one of them still counts.
  const formerHostsRef = useRef<Set<string>>(new Set());
  // Whether the connection was ever up in this room, and has been down since.
  const wasLiveRef = useRef(false);
  const wasAwayRef = useRef(false);
  // Running while a returning host waits for the room's copy.
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const owedRef = useRef<OwedSession | null>(null);

  // Visitor rooms only. Members the host removed: their rows are ignored
  // even while they stay connected (participants keep the list too, from
  // the trusted host's kick messages).
  const blockedRef = useRef<Set<string>>(new Set());
  // Ids in presence at the last members change, to spot newcomers.
  const seenMembersRef = useRef<Set<string>>(new Set());
  const joinSnapshotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Last change to the session from anyone; the idle prompt counts from it.
  const lastActivityRef = useRef(Date.now());
  // One "too big to send" toast per run of oversize sessions.
  const oversizeWarnedRef = useRef(false);

  const endHold = useCallback(() => {
    if (holdTimerRef.current !== null) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
  }, []);
  const clearOwed = useCallback(() => {
    const timer = owedRef.current?.timer;
    if (timer) clearTimeout(timer);
    owedRef.current = null;
  }, []);
  useEffect(
    () => () => {
      endHold();
      clearOwed();
    },
    [liveRoomCode, endHold, clearOwed]
  );

  // Reset promotion when room code changes — a new room means a fresh
  // host election state.
  useEffect(() => {
    setPromoted(false);
    setLeftReason(null);
    setIdleWarning(false);
    electedHostIdRef.current = null;
    trustedHostIdRef.current = null;
    hostAbsentSinceRef.current = null;
    founderIdRef.current = null;
    formerHostsRef.current = new Set();
    wasLiveRef.current = false;
    wasAwayRef.current = false;
    mayHaveMissedRef.current = false;
    blockedRef.current = new Set();
    seenMembersRef.current = new Set();
    lastActivityRef.current = Date.now();
    oversizeWarnedRef.current = false;
  }, [roomCode]);

  const rememberBlocked = useCallback((id: string) => {
    const blocked = blockedRef.current;
    blocked.delete(id);
    blocked.add(id);
    while (blocked.size > MAX_BLOCKED) {
      const oldest = blocked.values().next().value;
      if (oldest === undefined) break;
      blocked.delete(oldest);
    }
  }, []);

  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIdleWarning(false);
  }, []);

  // Reconnect-race guard: skip the prune effect until presence has
  // actually synced at least once on the current channel. Without this,
  // the moment `isConnected` flips true (before the first sync event)
  // members is `[]` and the prune wipes every guest from the host's
  // local state.
  const hasSyncedRef = useRef(false);
  useEffect(() => {
    if (!room.isConnected) {
      hasSyncedRef.current = false;
      return;
    }
    if (room.members.length > 0) {
      hasSyncedRef.current = true;
    }
  }, [room.isConnected, room.members]);

  /**
   * Broadcast `s` as this peer's `poker:state`, votes redacted pre-reveal.
   * In a visitor room the text is stripped of control and bidi characters
   * and a payload over `VISITOR_LIMITS.maxPayloadChars` isn't sent at all
   * (receivers would drop it): the sender gets a toast instead.
   * A stand-in host names the founder, so whoever joins knows whose room it
   * is. `handover`: the session goes to its `hostId`, who hosts from now on.
   */
  const sendState = useCallback((s: Session, handover = false) => {
    const r = roomRef.current;
    if (r.isLocalOnly) return;
    // A host just back sends nothing until it has the room's copy.
    if (!handover && effectiveIsHostRef.current && holdTimerRef.current !== null) return;
    let state = redactVotesForBroadcast(s, r.userId);
    const founder = founderIdRef.current;
    const extra = {
      ...(founder !== null && founder !== r.userId && (handover || effectiveIsHostRef.current)
        ? { founder }
        : {}),
      ...(handover ? { handover } : {}),
    };
    if (visitorRef.current) {
      state = toVisitorWire(state);
      const envelope = { state, by: r.userId, ...extra };
      if (!isWithinJsonSize(envelope, VISITOR_LIMITS.maxPayloadChars)) {
        if (!oversizeWarnedRef.current) {
          oversizeWarnedRef.current = true;
          toast.error("This session is too big to share live", {
            description:
              "The room isn't getting your changes. Shorten or remove some story descriptions to send it again.",
          });
        }
        return;
      }
      oversizeWarnedRef.current = false;
      r.broadcast("poker:state", envelope);
      return;
    }
    r.broadcast("poker:state", { state, by: r.userId, ...extra });
  }, []);

  // The connection is back after a drop. Someone may have hosted meanwhile,
  // so a host waits for their hand-over, then sends the session either way:
  // the others missed whatever it did while it was down. (Before the effects
  // below, which would send the old copy at once.)
  useEffect(() => {
    if (!liveRoomCode || room.isLocalOnly) return;
    if (!room.isConnected) {
      if (wasLiveRef.current) wasAwayRef.current = true;
      // How long the host has been away can't be told from in here.
      hostAbsentSinceRef.current = null;
      endHold();
      return;
    }
    const back = wasLiveRef.current && wasAwayRef.current;
    wasLiveRef.current = true;
    if (back) mayHaveMissedRef.current = true;
    if (!back || !effectiveIsHostRef.current) return;
    endHold();
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      const s = sessionRef.current;
      if (s && effectiveIsHostRef.current) sendState(s);
    }, HAND_BACK_WAIT_MS);
  }, [liveRoomCode, room.isLocalOnly, room.isConnected, endHold, sendState]);

  /** This client's own row again, for a host who may not have its last card. */
  const sendOwnRow = useCallback(() => {
    mayHaveMissedRef.current = false;
    const s = sessionRef.current;
    const own = s?.participants.find((p) => p.id === roomRef.current.userId);
    // A dot is a card this page doesn't know itself (it was loaded again).
    if (s && own && own.vote !== REDACTED_VOTE) sendState(s);
  }, [sendState]);

  /** Hand over what this client kept for the host, again until the host's copy holds it. */
  const sendOwed = useCallback(() => {
    const owed = owedRef.current;
    if (!owed) return;
    if (owed.timer !== null) clearTimeout(owed.timer);
    owed.timer = null;
    if (owed.tries >= HAND_BACK_TRIES) {
      const there = new Set(sessionRef.current?.stories.map((st) => st.id));
      const lost = owed.session.stories.filter((st) => !there.has(st.id));
      owedRef.current = null;
      if (owed.hosted && lost.length > 0) {
        toast.warning(
          `${lost.length} ${lost.length === 1 ? "story" : "stories"} didn't reach ${owed.to.name}`,
          { description: `Ask them to add: ${lost.map((st) => `“${st.title}”`).join(", ")}` }
        );
      }
      return;
    }
    owed.tries += 1;
    sendState({ ...owed.session, hostId: owed.to.id, host: owed.to.name }, true);
    owed.timer = setTimeout(sendOwed, HAND_BACK_RETRY_MS);
  }, [sendState]);

  /**
   * `to` hosts from now on: the founder is back, or two stand-ins met. This
   * client follows them, keeps what the room holds for them, and sends it when
   * it is the one to (`answer`: it hosted, or whoever did is gone too).
   */
  const follow = useCallback(
    (to: { id: string; name: string }, answer: boolean) => {
      const cur = sessionRef.current;
      if (!cur) return;
      const hosted = effectiveIsHostRef.current;
      formerHostsRef.current.add(trustedHostIdRef.current ?? cur.hostId);
      trustedHostIdRef.current = to.id;
      electedHostIdRef.current = null;
      hostAbsentSinceRef.current = null;
      effectiveIsHostRef.current = false;
      setPromoted(false);
      endHold();
      clearOwed();
      owedRef.current = {
        to: { id: to.id, name: to.name },
        session: cur,
        hosted,
        tries: 0,
        timer: null,
      };
      if (answer) sendOwed();
      setLocalSession((prev) => (prev ? { ...prev, hostId: to.id, host: to.name } : prev));
      if (hosted) {
        // A warning, so it shows here at once: other toasts wait while a ceremony is on.
        toast.warning(
          to.id === founderIdRef.current
            ? `${to.name} is back and hosts the room again`
            : `${to.name} hosts the room now`
        );
      }
    },
    [clearOwed, endHold, sendOwed]
  );

  /** The host's own copy arrived: done, or it lacks something this client kept for them. */
  const checkOwed = useCallback(
    (fromHost: Session) => {
      const owed = owedRef.current;
      if (!owed || fromHost.hostId !== owed.to.id) return;
      if (missingFrom(fromHost, owed.session).length === 0) {
        clearOwed();
        return;
      }
      // The stand-in's hand-over got lost, or they are gone: everyone has the
      // same copy, so one after the other, until the host's has it all.
      const { members, userId } = roomRef.current;
      const rank = members.filter((m) => m.id !== owed.to.id && m.id < userId).length;
      if (owed.timer !== null) clearTimeout(owed.timer);
      owed.timer = setTimeout(sendOwed, owed.hosted ? 200 : 600 + rank * 400);
    },
    [clearOwed, sendOwed]
  );

  /**
   * A hand-over sent to this client: host from here on, with the room's copy
   * and this one's made into one session. False when it isn't for this client
   * to take: it never lost the room, and it isn't its host coming back without
   * a session (the page was loaded again, from the link).
   */
  const takeOver = useCallback(
    (handed: Session, by: string, founder: string | null): boolean => {
      const { userId, members } = roomRef.current;
      const me = members.find((m) => m.id === userId);
      const hosting = effectiveIsHostRef.current;
      const mayTake = hosting
        ? wasAwayRef.current || formerHostsRef.current.has(by)
        : sessionRef.current === null || (founder === userId && trustedHostIdRef.current === by);
      if (!mayTake) return false;
      // Waiting for it (or nothing here yet): the room's round goes on. Later,
      // this host has gone on itself, and only what it lacks is added.
      const whole = !hosting || holdTimerRef.current !== null;
      endHold();
      founderIdRef.current ??= founder ?? userId;
      effectiveIsHostRef.current = true;
      if (!isHostRef.current) setPromoted(true);
      setSession((prev) =>
        whole || !prev
          ? takeBackRoom(prev, handed, { id: userId, name: me?.name ?? handed.host })
          : addFromRoom(prev, handed)
      );
      if (whole) {
        // A warning, so it shows here at once: other toasts wait while a ceremony is on.
        toast.warning("You're hosting again", {
          description: "What the room did while you were away is kept.",
        });
      }
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [endHold]
  );

  /** The founder is in the room while this client follows someone else: the room is theirs again. */
  const followFounder = useCallback(() => {
    const { members, userId } = roomRef.current;
    const founder = founderIdRef.current;
    const trusted = trustedHostIdRef.current ?? sessionRef.current?.hostId ?? null;
    if (isHostRef.current || founder === null || founder === userId) return;
    if (trusted === null || trusted === founder) return;
    const back = members.find((m) => m.id === founder);
    if (!back) return;
    const answers =
      effectiveIsHostRef.current ||
      (!members.some((m) => m.id === trusted) && electNewHost(members, founder)?.id === userId);
    follow(back, answers);
  }, [follow]);

  // Inbound: validate, then merge. The merge rejects host-only field
  // mutations from non-host peers (both for the host receiver and for
  // guests) and bounds votes to the active scale.
  useEffect(() => {
    if (!liveRoomCode || room.isLocalOnly) return;
    const off = roomRef.current.subscribeToEvent("poker:state", (raw) => {
      if (!raw || typeof raw !== "object") return;
      const env = raw as { state?: unknown; by?: unknown; founder?: unknown; handover?: unknown };
      if (typeof env.by === "string" && env.by === roomRef.current.userId) return;
      if (!isValidSession(env.state)) return;
      const next = env.state;
      const inVisitorRoom = visitorRef.current;
      if (inVisitorRoom && !isVisitorRoomSession(next, roomCodeRef.current ?? "")) return;
      const envBy = typeof env.by === "string" ? env.by : null;
      const { members, userId } = roomRef.current;
      const presentMemberIds = new Set(members.map((m) => m.id));
      const sender =
        envBy !== null && !(inVisitorRoom && blockedRef.current.has(envBy))
          ? members.find((m) => m.id === envBy)
          : undefined;
      if (sender && env.handover === true && next.hostId === userId) {
        if (takeOver(next, sender.id, memberIdOf(env.founder, inVisitorRoom))) return;
      }
      if (sender && next.hostId === sender.id) {
        // The founder's own copy can beat the news that they are back.
        if (sender.id === founderIdRef.current) followFounder();
        // Two stand-ins, each hosting while the other was away: whoever has
        // been in the room longest goes on.
        else if (
          effectiveIsHostRef.current &&
          !isHostRef.current &&
          founderIdRef.current !== userId
        ) {
          const both = members.filter((m) => m.id === sender.id || m.id === userId);
          if (electNewHost(both, "")?.id === sender.id) follow(sender, true);
        }
      }
      // If the trusted host is not in presence, accept a hostId change
      // from whichever peer the deterministic election picks — every
      // receiver runs the same computation so the new host's broadcast
      // converges across peers without waiting for each receiver's
      // migration timer to fire.
      let elected = electedHostIdRef.current;
      const trusted = trustedHostIdRef.current;
      if (elected === null && trusted !== null && !presentMemberIds.has(trusted)) {
        const newHost = electNewHost(members, trusted);
        if (newHost) elected = newHost.id;
      }
      // Visitor rooms: only seated members (presence lists at most 20) who
      // haven't been removed may change anything.
      const admit = inVisitorRoom
        ? (id: string) => presentMemberIds.has(id) && !blockedRef.current.has(id)
        : undefined;
      setLocalSession((prev) => {
        const merged = mergePokerState({
          prev,
          next,
          envBy,
          trustedHostId: trustedHostIdRef.current,
          presentMemberIds,
          receiverId: roomRef.current.userId,
          electedHostId: elected,
          admit,
        });
        if (merged) {
          trustedHostIdRef.current = merged.hostId;
          if (electedHostIdRef.current && merged.hostId === electedHostIdRef.current) {
            electedHostIdRef.current = null;
          }
          if (founderIdRef.current === null) {
            founderIdRef.current = memberIdOf(env.founder, inVisitorRoom) ?? merged.hostId;
          }
          if (envBy === merged.hostId && hostMissesOwnVote(next, merged, roomRef.current.userId)) {
            resendOwnRowRef.current = true;
          }
        }
        // Someone else changed something: the room isn't idle. (A ref, not
        // state: the keepalive tick re-reads it and clears the prompt.)
        if (inVisitorRoom && merged !== prev) lastActivityRef.current = Date.now();
        return merged;
      });
      if (sender && next.hostId === sender.id) checkOwed(next);
    });
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveRoomCode, room.isLocalOnly]);

  // Visitor rooms: the host's page was loaded again and joined from the link,
  // so the room's host is present but has no session, and nobody gets one from
  // it. It asks, and the person next in line hands it over. (Anyone else still
  // waiting asks too: only the host everyone follows is answered.)
  const waiting = visitor && !isHost && session === null;
  useEffect(() => {
    if (!waiting || !liveRoomCode || room.isLocalOnly || !room.isConnected) return;
    const id = setInterval(() => {
      roomRef.current.broadcast("poker:ask", { by: roomRef.current.userId });
    }, ASK_SESSION_MS);
    return () => clearInterval(id);
  }, [waiting, liveRoomCode, room.isLocalOnly, room.isConnected]);
  useEffect(() => {
    if (!visitor || !liveRoomCode || room.isLocalOnly) return;
    return roomRef.current.subscribeToEvent("poker:ask", (raw) => {
      const by = raw && typeof raw === "object" ? (raw as { by?: unknown }).by : null;
      const { members, userId } = roomRef.current;
      const host = members.find((m) => m.id === by);
      const cur = sessionRef.current;
      if (!host || !cur || effectiveIsHostRef.current) return;
      if (host.id !== trustedHostIdRef.current) return;
      if (electNewHost(members, host.id)?.id !== userId) return;
      sendState({ ...cur, hostId: host.id, host: host.name }, true);
    });
  }, [visitor, liveRoomCode, room.isLocalOnly, sendState]);

  // A vote and the host's state crossed on the way: this client kept its
  // card, so the host gets it again.
  useEffect(() => {
    if (!resendOwnRowRef.current || !session) return;
    resendOwnRowRef.current = false;
    sendState(session);
  }, [session, sendState]);

  // Heartbeat: effective host re-broadcasts every HEARTBEAT_MS so late
  // joiners converge without requiring the host to make a UI change.
  // Broadcast payload is redacted pre-reveal — votes never traverse the
  // wire in cleartext via the host's heartbeat.
  // A visitor room's host sends a 30 s keepalive instead (newcomers get a
  // snapshot from the effect below) and checks for idleness on each tick.
  useEffect(() => {
    if (!effectiveIsHost || !liveRoomCode || room.isLocalOnly) return;
    if (!room.isConnected) return;
    const id = setInterval(
      () => {
        if (visitorRef.current) {
          const idleFor = Date.now() - lastActivityRef.current;
          if (idleFor >= VISITOR_LIMITS.idleMs + IDLE_GRACE_MS) {
            roomRef.current.broadcast("poker:session-ended", { by: roomRef.current.userId });
            setIdleWarning(false);
            setLeftReason("idle");
            return;
          }
          setIdleWarning(idleFor >= VISITOR_LIMITS.idleMs);
        }
        const s = sessionRef.current;
        if (s) sendState(s);
      },
      visitor ? VISITOR_LIMITS.keepaliveMs : HEARTBEAT_MS
    );
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveIsHost, liveRoomCode, room.isLocalOnly, room.isConnected, visitor]);

  // Visitor rooms: when someone new appears in presence, the host sends
  // them the session (debounced, so a burst of joins costs one snapshot).
  useEffect(() => {
    if (!visitor || !effectiveIsHost || !liveRoomCode || room.isLocalOnly) return;
    if (!room.isConnected) return;
    const self = roomRef.current.userId;
    const ids = room.members.map((m) => m.id);
    const seen = seenMembersRef.current;
    const fresh = ids.some((id) => id !== self && !seen.has(id));
    seenMembersRef.current = new Set(ids);
    if (!fresh) return;
    if (joinSnapshotTimerRef.current !== null) clearTimeout(joinSnapshotTimerRef.current);
    joinSnapshotTimerRef.current = setTimeout(() => {
      joinSnapshotTimerRef.current = null;
      const s = sessionRef.current;
      if (s && effectiveIsHostRef.current) sendState(s);
    }, JOIN_SNAPSHOT_DEBOUNCE_MS);
    // Not cleared on every members change (someone leaving must not cancel
    // a pending snapshot); the unmount effect below clears it.
  }, [
    visitor,
    effectiveIsHost,
    liveRoomCode,
    room.isLocalOnly,
    room.isConnected,
    room.members,
    sendState,
  ]);

  useEffect(
    () => () => {
      if (joinSnapshotTimerRef.current !== null) clearTimeout(joinSnapshotTimerRef.current);
      joinSnapshotTimerRef.current = null;
    },
    [liveRoomCode]
  );

  // Visitor rooms: every client leaves after the hard TTL, whatever else
  // happens. The host tells everyone first, so the room ends with it.
  useEffect(() => {
    if (!visitor || !liveRoomCode) return;
    const t = setTimeout(() => {
      if (effectiveIsHostRef.current && !roomRef.current.isLocalOnly) {
        roomRef.current.broadcast("poker:session-ended", { by: roomRef.current.userId });
      }
      setIdleWarning(false);
      setLeftReason("expired");
    }, VISITOR_LIMITS.hardTtlMs);
    return () => clearTimeout(t);
  }, [visitor, liveRoomCode]);

  // Visitor rooms: the trusted host's control messages. `poker:kick` for
  // this client makes it leave (and stop re-seating itself); for anyone
  // else it adds them to this client's ignore list. `poker:session-ended`
  // makes every participant leave instead of electing a new host.
  useEffect(() => {
    if (!visitor || !liveRoomCode || room.isLocalOnly) return;
    const fromTrustedHost = (raw: unknown): Record<string, unknown> | null => {
      if (!raw || typeof raw !== "object") return null;
      const env = raw as Record<string, unknown>;
      const r = roomRef.current;
      if (typeof env.by !== "string" || env.by === r.userId) return null;
      if (env.by !== trustedHostIdRef.current) return null;
      if (!r.members.some((m) => m.id === env.by)) return null;
      return env;
    };
    const offKick = roomRef.current.subscribeToEvent("poker:kick", (raw) => {
      const env = fromTrustedHost(raw);
      if (!env || typeof env.id !== "string" || env.id.length > 64) return;
      if (env.id === roomRef.current.userId) {
        setLeftReason("kicked");
        return;
      }
      rememberBlocked(env.id);
    });
    const offEnded = roomRef.current.subscribeToEvent("poker:session-ended", (raw) => {
      if (fromTrustedHost(raw)) setLeftReason("host-ended");
    });
    return () => {
      offKick();
      offEnded();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitor, liveRoomCode, room.isLocalOnly]);

  // Host-side ghost cleanup: when a participant's realtime presence
  // drops (tab close, navigate away, network blip), prune their entry
  // from the session and re-broadcast. The host's own row stays
  // regardless of presence: the host's `track()` may not have completed
  // yet on the very first render, and we never want the host to prune
  // themselves.
  useEffect(() => {
    if (!effectiveIsHost || !liveRoomCode || room.isLocalOnly) return;
    if (!room.isConnected) return;
    if (!hasSyncedRef.current) return;
    if (room.members.length === 0) return;
    const present = new Set(room.members.map((m) => m.id));
    const prev = sessionRef.current;
    if (!prev) return;
    const keep = prev.participants.filter((p) => p.id === prev.hostId || present.has(p.id));
    if (keep.length === prev.participants.length) return;
    setSession({ ...prev, participants: keep });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveIsHost, liveRoomCode, room.isLocalOnly, room.isConnected, room.members]);

  // Host migration: if the trusted host has been absent from members
  // for >HOST_MIGRATION_DELAY_MS, the earliest-joined remaining peer
  // (by `joinedAt`) promotes itself. The election is deterministic so
  // all peers independently update their trustedHostId to the same
  // candidate; the new host's broadcasts then pass the merge defence.
  // The original host back in presence ends that at once (`followFounder`).
  useEffect(() => {
    if (!liveRoomCode || room.isLocalOnly) return;
    if (!room.isConnected) return;
    if (!hasSyncedRef.current) return;
    const s = sessionRef.current;
    if (!s) return;
    followFounder();
    const trusted = trustedHostIdRef.current ?? s.hostId;
    if (room.members.some((m) => m.id === trusted)) {
      electedHostIdRef.current = null;
      hostAbsentSinceRef.current = null;
      // The host's copy only shows a dot, so nothing tells this client that
      // the card behind it is an older one.
      if (mayHaveMissedRef.current && !effectiveIsHostRef.current) sendOwnRow();
      return;
    }
    const newHost = electNewHost(room.members, trusted);
    if (!newHost) return;
    if (hostAbsentSinceRef.current === null) {
      hostAbsentSinceRef.current = Date.now();
    }
    mayHaveMissedRef.current = true;
    const remaining = Math.max(
      0,
      HOST_MIGRATION_DELAY_MS - (Date.now() - hostAbsentSinceRef.current)
    );
    const timer = setTimeout(() => {
      const stillMissing = !roomRef.current.members.some((m) => m.id === trusted);
      if (!stillMissing) return;
      const reelected = electNewHost(roomRef.current.members, trusted);
      if (!reelected) return;
      electedHostIdRef.current = reelected.id;
      formerHostsRef.current.add(trusted);
      if (reelected.id === roomRef.current.userId) {
        // Update the ref synchronously so the setSession call below
        // takes the host branch (skips preserveHostOnlyFields). React's
        // setPromoted batches into the next render, but the ref has to
        // reflect the new authority right now.
        effectiveIsHostRef.current = true;
        setPromoted(true);
        const cur = sessionRef.current;
        if (cur) {
          // With what the last host never got from this client, if anything.
          const owed = owedRef.current;
          const whole = owed ? addFromRoom(cur, owed.session) : cur;
          clearOwed();
          setSession({ ...withoutUnknownVotes(whole), hostId: reelected.id, host: reelected.name });
        }
      } else {
        trustedHostIdRef.current = reelected.id;
        // The new host knew this card only as a dot: send it again.
        sendOwnRow();
      }
    }, remaining);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveRoomCode, room.isLocalOnly, room.isConnected, room.members]);

  const setSession = useCallback(
    (updater: Session | ((prev: Session | null) => Session | null)) => {
      if (visitorRef.current) markActivity();
      setLocalSession((prev) => {
        let next =
          typeof updater === "function"
            ? (updater as (p: Session | null) => Session | null)(prev)
            : updater;
        if (next && prev && !effectiveIsHostRef.current) {
          next = preserveHostOnlyFields(prev, next);
        }
        if (next) {
          next = clampCurrentStoryIdx(next);
        }
        if (next && !roomRef.current.isLocalOnly) {
          sendState(next);
        }
        if (next) {
          trustedHostIdRef.current = next.hostId;
        } else {
          trustedHostIdRef.current = null;
        }
        return next;
      });
    },
    [markActivity, sendState]
  );

  const broadcastSessionEnded = useCallback(() => {
    if (!roomRef.current.isLocalOnly) {
      roomRef.current.broadcast("poker:session-ended", {
        by: roomRef.current.userId,
      });
    }
  }, []);

  const subscribeToSessionEnded = useCallback((handler: () => void) => {
    return roomRef.current.subscribeToEvent("poker:session-ended", (raw) => {
      if (!raw || typeof raw !== "object") return;
      const env = raw as { by?: unknown };
      if (typeof env.by !== "string") return;
      // Only the trusted host can declare the session ended.
      if (env.by !== trustedHostIdRef.current) return;
      handler();
    });
  }, []);

  const kick = useCallback(
    (id: string) => {
      const r = roomRef.current;
      if (!visitorRef.current || !effectiveIsHostRef.current || r.isLocalOnly) return;
      if (id === r.userId) return;
      rememberBlocked(id);
      setSession((prev) => (prev ? removePlayer(prev, id) : prev));
      r.broadcast("poker:kick", { by: r.userId, id });
    },
    [rememberBlocked, setSession]
  );

  const endRoom = useCallback(() => {
    if (!visitorRef.current) return;
    if (effectiveIsHostRef.current) broadcastSessionEnded();
    setIdleWarning(false);
    setLeftReason("ended");
  }, [broadcastSessionEnded]);

  return {
    session,
    setSession,
    isConnected: room.isConnected,
    isLocalOnly: room.isLocalOnly,
    userId: room.userId,
    isHost: effectiveIsHost,
    broadcastSessionEnded,
    subscribeToSessionEnded,
    memberCount: room.members.length,
    roomFull: room.roomFull,
    leftReason,
    kick,
    endRoom,
    idleWarning,
    keepRoomOpen: markActivity,
    // Visitor rooms only: the countdown and reactions, trusting the session's
    // host as the session itself does (unsigned, like `poker:state`).
    extras:
      visitor && liveRoomCode
        ? {
            tool: "planning-poker",
            code: liveRoomCode,
            role: effectiveIsHost ? "host" : "participant",
            selfId: room.userId,
            hostId: effectiveIsHost ? room.userId : (session?.hostId ?? null),
            live: !room.isLocalOnly && !room.roomFull && leftReason === null,
            channel: room,
            signer: null,
            // Removed members, from the host's kicks (participants keep the list too).
            blocked: (id: string) => blockedRef.current.has(id),
          }
        : null,
  };
}
