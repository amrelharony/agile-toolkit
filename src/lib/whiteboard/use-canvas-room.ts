"use client";

/**
 * Canvas-room hook: glues the diff-sync layer to a Supabase room.
 *
 * Responsibilities:
 *   1. Subscribe to `whiteboard:patch` / `whiteboard:heartbeat` /
 *      `whiteboard:request` from peers and merge into the workspace store.
 *   2. Watch the workspace store's `whiteboardObjects` for this board, and
 *      on every local change emit a `whiteboard:patch` containing only
 *      the diff vs the previous snapshot.
 *   3. Emit a heartbeat every 10s for drift recovery.
 *   4. Respond to peers' `whiteboard:request` for specific IDs.
 *   5. The board session (lib/whiteboard/session, PR 13) on its own
 *      `whiteboard:session` event: this client's changes as made, a
 *      facilitator's record with every heartbeat, the owner's own again
 *      over a record it rejects. A guest joins with
 *      `whiteboard:request {all: true}`, which ONE peer answers (the board
 *      in runs of JOIN_CHUNK, and the record), and the room says when the
 *      board has come (`synced`).
 *   6. Dot vote ballots (lib/whiteboard/dot-vote, PR 15) on their own
 *      `whiteboard:ballot` event: each voter sends its own, coalesced to
 *      one a second, again with every heartbeat and to a joiner. A
 *      commenter votes, so neither way is behind the read-only gate; a
 *      viewer only takes them in.
 *   7. Private writing (lib/whiteboard/private-writing, PR 16): every
 *      send of board objects goes through its forWire, which blanks the
 *      words of this client's own private notes: a change's patch and
 *      its removal copies, the heartbeat, a join's answer and a
 *      request's answer. Activity lines go through activityForWire. What
 *      comes in goes through guardInbound: a copy of one of this
 *      client's private notes keeps its words here (or a guest's stash
 *      after a reload, lib/whiteboard/private-stash), and a teammate's
 *      keeps none.
 *
 *   8. Pictures (lib/whiteboard/picture-wire): a board goes out in
 *      messages a live room carries, its pictures after its notes, and a
 *      picture that only moved goes without itself (`moved`).
 *   9. Deletions (lib/whiteboard/deleted-objects): remembered while the
 *      page is open, so a teammate who was away when one happened is told
 *      of it when back, rather than bringing the object back for everyone.
 *
 * Uses `useRoom`'s primitive event channel — we don't use its built-in
 * `setState` / state-sync at all (that's the full-state pattern we're
 * replacing).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { readLastRestoreAt } from "@/lib/data/backup-meta";
import { useRoom } from "@/lib/realtime/use-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardActivityEvent, WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  MAX_PATCH_ITEMS,
  buildHeartbeat,
  bumpVersion,
  createDiffer,
  deletedBefore,
  detectDrift,
  keptReveal,
  mergeInbound,
  outgoingPatches,
  removalPatches,
  type Differ,
  type WhiteboardHeartbeat,
  type WhiteboardPatch,
  type WhiteboardRequest,
} from "./diff-sync";
import { createDeletedObjects, tombstone, type DeletedObjects } from "./deleted-objects";
import { isValidObject, neverFlat, MAX_ID_LEN, MAX_COORD, MAX_VERSION } from "./object-validator";
import { activityForWire, forWire, guardInbound } from "./private-writing";
import { readPrivateStash } from "./private-stash";
import { boardChanges, noteRemoteChange } from "./remote-changes";
import { createRecentEdits } from "./recent-edits";
import { partMoved, wireRuns, withPictures, type MovedPicture } from "./picture-wire";
import {
  JOIN_CHUNK,
  answerDelayMs,
  isFacilitator,
  readSessionMessage,
  type SessionMessage,
} from "./session";
import { reassertBoardSession, receiveBoardSession, useBoardSessionStore } from "./session-store";
import { sessionForWire } from "./session-timer";
import { BALLOT_VERSION, readBallotMessage, type BallotMessage } from "./dot-vote";
import {
  bumpMyBallot,
  currentDotVote,
  myBallot,
  receiveBallot,
  useDotVoteStore,
} from "./dot-vote-store";

const HEARTBEAT_MS = 10_000;

/** `boardId`'s objects as the workspace holds them now. */
const boardSlice = (boardId: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === boardId);

/** Bidi-override / isolate codepoints + C0 controls + LRM/RLM/ALM.
 * Mirrors the regex in `use-canvas-presence.ts:72` so the activity log
 * and the presence layer reject the same hostile characters (RTL spoof
 * of another user's name, control chars that mangle log readouts).
 * Built from `\u` escapes so the source stays pure ASCII — raw bidi
 * chars in a regex literal get mangled by git autocrlf / editor save. */
const RTL_OVERRIDE_RE = new RegExp(
  "[\\u0000-\\u001F\\u007F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]"
);
/** Reject activity events whose `at` is older than this — mirrors the
 * activity log's effective retention. A hostile peer broadcasting
 * `at: 0` (1970) would otherwise land in the rolling log with a
 * stable past timestamp, sorting above legitimate entries forever. */
const ACTIVITY_PAST_TOLERANCE_MS = 24 * 60 * 60_000;
/** Dedicated inbound dedup window for `whiteboard:activity`. Sized
 * independently of the visible activity log so a buffered/retransmitted
 * broadcast that arrives after the rolling log has rotated past its id
 * still gets deduped. */
const ACTIVITY_DEDUP_RING_SIZE = 500;
/** Max number of recent activity events to fan back out on
 * `whiteboard:request`. Lets a guest joining mid-session populate their
 * local activity stream without a dedicated bootstrap event. Receiver
 * dedups by id so re-delivering events they already have is harmless. */
const ACTIVITY_BOOTSTRAP_MAX = 50;
/** Random jitter ceiling for drift-recovery requests. Each peer that
 * notices drift waits 0…N ms before sending a `whiteboard:request`,
 * and cancels its own request if it sees somebody else's first. This
 * prevents N peers from each blasting the same ID list back at the
 * source after a single heartbeat. */
const DRIFT_REQUEST_JITTER_MS = 400;
/** Tolerance window for past `expiresAt` on spotlight broadcasts. Without
 * this, a peer whose clock is even a few seconds behind ours will see
 * legitimate spotlight events as already-expired and silently drop them.
 * 30 s comfortably covers typical NTP drift. */
const SPOTLIGHT_PAST_TOLERANCE_MS = 30_000;
/** A requester gets one answer to its join (or session request) at most this often, ms. */
const ANSWER_EVERY_MS = 5_000;
/** A guest whose board hasn't come asks again at most this often, ms, as peers show up. */
const REJOIN_EVERY_MS = 3_000;
/** How long a joiner gathers the votes in its answer's runs before asking for their ballots, ms. */
const BALLOT_ASK_MS = 250;
/** Between one message of pictures and the next, in an answer: each is near the size limit. */
const PICTURE_GAP_MS = 120;

/**
 * A voter sends its ballot at most this often, ms: a burst of dots goes
 * as one message, well inside the room's per-client budget (10 a second).
 */
const BALLOT_EVERY_MS = 1_000;
/**
 * How long a voter waits before sending its ballot to a joiner, ms, past
 * the join's own answers (answerDelayMs: 300 at most), so the record of
 * the vote has come first: a ballot for a vote not seen yet is dropped.
 */
const BALLOT_ANSWER_AFTER_MS = 400;

/** A join's answer comes in two parts, each from whoever sends it first. */
type AnswerPart = "session" | "objects";

// ─── Runtime payload guards ─────────────────────────────────────────────
// Remote peers can in principle send anything on the channel (compromised
// account, mismatched client version, browser extension injecting traffic).
// Guard each broadcast type before trusting it — a malformed message
// should be dropped, not crash the receiver.
//
// The object-shape check (`isValidObject`) lives in `./object-validator`
// so the clipboard / drag-drop ingest paths run the SAME check — a
// payload that the realtime layer would reject is also rejected at paste
// time, and vice versa.

/**
 * A patch as this client takes it, or null when it is no patch. An object
 * this board can't hold (a table over the cap, a kind from a newer build)
 * is left out and the rest taken: refused with it, a guest never got the
 * board it came with.
 */
function readPatch(raw: unknown): WhiteboardPatch | null {
  if (!isPatchShaped(raw)) return null;
  const { upserted, moved, ...rest } = raw;
  const patch: WhiteboardPatch = { ...rest, upserted: upserted.filter(isValidObject) };
  if (moved !== undefined) patch.moved = moved.filter(isValidMove);
  return patch;
}

/**
 * What of `objects` goes out. One no board would take (readPatch) stays
 * here: an old build refuses the whole message it comes in.
 */
function sendable(objects: readonly WhiteboardObject[]): WhiteboardObject[] {
  return objects.map(neverFlat).filter(isValidObject);
}

/** A picture that moved, without itself (picture-wire). */
function isValidMove(m: unknown): m is MovedPicture {
  if (!m || typeof m !== "object") return false;
  const { srcKey, ...rest } = m as Record<string, unknown>;
  if (typeof srcKey !== "string" || srcKey.length > 64) return false;
  return rest.type === "image" && isValidObject({ ...rest, src: "" });
}

/** Whether `raw` is a patch, its objects not looked at yet (readPatch). */
function isPatchShaped(
  raw: unknown
): raw is Omit<WhiteboardPatch, "upserted" | "moved"> & { upserted: unknown[]; moved?: unknown[] } {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.by !== "string" || r.by.length === 0 || r.by.length > MAX_ID_LEN) return false;
  // `at` is required by the WhiteboardPatch contract and stamped by
  // computePatch. Bound to a sane string length so a hostile peer
  // can't blow memory with a 50 MB ISO timestamp.
  if (typeof r.at !== "string" || r.at.length === 0 || r.at.length > 64) return false;
  // The joiner a join's answer is for (optional).
  if (
    r.for !== undefined &&
    (typeof r.for !== "string" || r.for.length === 0 || r.for.length > MAX_ID_LEN)
  )
    return false;
  // Removals told again (optional, `true` when present).
  if (r.again !== undefined && r.again !== true) return false;
  if (!Array.isArray(r.upserted) || !Array.isArray(r.removed)) return false;
  // Cap the payload to avoid memory blow-up via a hostile peer.
  if (r.upserted.length > MAX_PATCH_ITEMS || r.removed.length > MAX_PATCH_ITEMS) return false;
  for (const id of r.removed) {
    if (typeof id !== "string" || id.length === 0 || id.length > MAX_ID_LEN) return false;
  }
  if (r.moved === undefined) return true;
  return Array.isArray(r.moved) && r.moved.length <= MAX_PATCH_ITEMS;
}

function isValidHeartbeat(raw: unknown): raw is WhiteboardHeartbeat {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.by !== "string" || r.by.length === 0 || r.by.length > MAX_ID_LEN) return false;
  // `at` is required by the WhiteboardHeartbeat contract.
  if (typeof r.at !== "string" || r.at.length === 0 || r.at.length > 64) return false;
  if (!r.versions || typeof r.versions !== "object") return false;
  const vs = r.versions as Record<string, unknown>;
  const keys = Object.keys(vs);
  if (keys.length > 5_000) return false;
  for (const k of keys) {
    // Cap key length so a hostile peer can't blow memory with one
    // 50 MB key — same threat model as MAX_ID_LEN on object IDs.
    if (k.length === 0 || k.length > MAX_ID_LEN) return false;
    const v = vs[k];
    // Versions must be non-negative integers ≤ uint32. Without
    // Number.isInteger, a peer can send `2.5` and pass Number.isFinite;
    // without the MAX_VERSION cap (vs MAX_SAFE_INTEGER) a peer can
    // send 2^53-1, after which no future writer can win the LWW
    // comparison — the targeted object is locked forever (denial-of-
    // -write attack).
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > MAX_VERSION) return false;
  }
  return true;
}

function isValidRequest(raw: unknown): raw is WhiteboardRequest {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.by !== "string" || r.by.length === 0 || r.by.length > MAX_ID_LEN) return false;
  if (!Array.isArray(r.ids) || r.ids.length > 5_000) return false;
  for (const id of r.ids) {
    if (typeof id !== "string" || id.length === 0 || id.length > MAX_ID_LEN) return false;
  }
  // A join or a session request (optional flags, `true` when present).
  if (r.all !== undefined && r.all !== true) return false;
  if (r.session !== undefined && r.session !== true) return false;
  return true;
}

export interface CanvasRoomOptions {
  /** Tool ID — always "canvas" except for testing. */
  toolId?: string;
  /** Room ID — typically the board ID. `null` makes the hook a no-op (solo). */
  roomId: string | null;
  /** ID of the board this hook is syncing. */
  boardId: string;
  /** When true, this peer is in viewer/commenter mode — it RECEIVES
   * patches and presence but does NOT broadcast local store mutations.
   * Defense-in-depth against a hostile browser extension that flips
   * `readOnly` in the UI but can't suppress the broadcast effect. */
  readOnly?: boolean;
  /**
   * This peer votes in a dot vote (an editor, or a commenter): it sends
   * its ballot (`whiteboard:ballot`), read-only or not. Unset: an editor
   * does. Everyone takes the room's ballots in, a viewer too, for the
   * counts once revealed.
   */
  canVote?: boolean;
  /**
   * A guest opening the board: it asks the room for the whole board and
   * its session record as it connects (`whiteboard:request {all: true}`),
   * again as peers show up until the board comes, and `synced` says when
   * it has. Anyone else asks only for the session record.
   */
  join?: boolean;
}

export interface FocusBroadcast {
  /** World coords + size of the focus rect. */
  rect: { x: number; y: number; w: number; h: number };
  /** Sender — receivers ignore their own broadcasts. */
  by: string;
  /** Kind: "snap" forces the camera to fit-to-rect; "spotlight"
   * dims the surround but doesn't move the camera. */
  kind: "snap" | "spotlight";
  /** ISO timestamp. */
  at: string;
  /** Spotlight auto-clears after this epoch-ms; ignored for "snap". */
  expiresAt?: number;
}

function isValidFocus(raw: unknown): raw is FocusBroadcast {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.by !== "string" || r.by.length === 0 || r.by.length > MAX_ID_LEN) return false;
  if (r.kind !== "snap" && r.kind !== "spotlight") return false;
  if (!r.rect || typeof r.rect !== "object") return false;
  const rect = r.rect as Record<string, unknown>;
  // Reject NaN/Infinity AND magnitudes outside world bounds. Without
  // this, a hostile peer broadcasts {x:1e308,y:1e308}; fitToRects
  // divides by these and produces zoom ≈ 0 / NaN → recipients lose
  // their camera state with no recovery short of a page reload.
  if (
    typeof rect.x !== "number" ||
    !Number.isFinite(rect.x) ||
    Math.abs(rect.x) > MAX_COORD ||
    typeof rect.y !== "number" ||
    !Number.isFinite(rect.y) ||
    Math.abs(rect.y) > MAX_COORD ||
    typeof rect.w !== "number" ||
    !Number.isFinite(rect.w) ||
    rect.w <= 0 ||
    rect.w > MAX_COORD ||
    typeof rect.h !== "number" ||
    !Number.isFinite(rect.h) ||
    rect.h <= 0 ||
    rect.h > MAX_COORD
  )
    return false;
  // Spotlight must have a roughly-future expiresAt and can't camp on
  // screen forever (cap at 60s). Snap doesn't use expiresAt.
  //
  // We allow `expiresAt` to be up to SPOTLIGHT_PAST_TOLERANCE_MS in the
  // past — peers with NTP drift commonly diverge by 5–15 s, and without
  // the tolerance we silently drop perfectly legitimate spotlights from
  // those peers. The receive-side TTL effect treats negative TTLs as
  // already-expired and clears immediately, so accepting a slightly-past
  // expiresAt is safe.
  if (r.kind === "spotlight") {
    if (typeof r.expiresAt !== "number" || !Number.isFinite(r.expiresAt)) return false;
    const now = Date.now();
    if (r.expiresAt < now - SPOTLIGHT_PAST_TOLERANCE_MS || r.expiresAt > now + 60_000) return false;
  }
  return true;
}

/**
 * Shape validator for inbound `whiteboard:activity` events.
 *
 * Receivers feed validated events into `appendWhiteboardActivity` which
 * has its own caps; this is the first-line defence against a hostile
 * peer flooding the activity ring or injecting oversized author/summary
 * strings that would survive the store's CHECK constraints. Matches the
 * store's per-field caps (workspace-store.ts lines 890–895).
 */
function isValidActivityEvent(raw: unknown): raw is WhiteboardActivityEvent {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || r.id.length === 0 || r.id.length > 100) return false;
  if (typeof r.boardId !== "string" || r.boardId.length === 0 || r.boardId.length > 100)
    return false;
  if (typeof r.at !== "number" || !Number.isFinite(r.at)) return false;
  // Reject far-future timestamps to mirror the history_events guard —
  // 5 minutes of clock skew is the same window we use elsewhere.
  if (r.at > Date.now() + 5 * 60_000) return false;
  // Reject far-past timestamps so a hostile peer can't land an event
  // with `at: 0` (1970) that sorts above legitimate entries forever.
  if (r.at < Date.now() - ACTIVITY_PAST_TOLERANCE_MS) return false;
  if (typeof r.author !== "string" || r.author.length === 0 || r.author.length > 200) return false;
  if (RTL_OVERRIDE_RE.test(r.author)) return false;
  if (typeof r.kind !== "string" || r.kind.length === 0 || r.kind.length > 64) return false;
  if (RTL_OVERRIDE_RE.test(r.kind)) return false;
  if (typeof r.summary !== "string" || r.summary.length === 0 || r.summary.length > 1000)
    return false;
  if (RTL_OVERRIDE_RE.test(r.summary)) return false;
  // `by` is optional for backward compatibility with pre-fix events
  // already persisted in localStorage. When present it must look like
  // a valid identity id (length-bounded). Receivers cross-check against
  // the live presence roster as a soft identity-binding gate.
  if (r.by !== undefined) {
    if (typeof r.by !== "string" || r.by.length === 0 || r.by.length > MAX_ID_LEN) return false;
  }
  return true;
}

export function useCanvasRoom({
  toolId = "canvas",
  roomId,
  boardId,
  readOnly = false,
  canVote = !readOnly,
  join = false,
}: CanvasRoomOptions): {
  isConnected: boolean;
  userId: string;
  /**
   * The board has come: for a joining guest, once a peer's answer (or
   * any of the board's objects) arrives; always, for anyone else, and
   * without a live room.
   */
  synced: boolean;
  /** Broadcast a "follow me" / "look here" event to peers. `snap` is
   * the "Bring everyone to me" gesture — peers' cameras fit to the
   * supplied rect. `spotlight` highlights the rect without moving
   * peer cameras. */
  broadcastFocus: (
    kind: "snap" | "spotlight",
    rect: { x: number; y: number; w: number; h: number }
  ) => void;
  /** Peer focus event from realtime. Receivers use this to render
   * the spotlight overlay or snap their camera. */
  remoteFocus: FocusBroadcast | null;
  /** Broadcast a board-activity event so peers see e.g. "Alice added
   * 1 sticky" in their own activity stream. Receivers append to their
   * own workspaceActivityLog; the broadcast carries the sender's name
   * (from local presence). Skipped silently when readOnly. */
  broadcastActivity: (event: WhiteboardActivityEvent) => void;
} {
  // We don't use the `state-sync` channel — all cross-peer data flows
  // through our own validated `whiteboard:*` broadcast events. By passing
  // a `validateState` that always rejects, a hostile peer can't trigger
  // `setStateInternal` re-renders or bloat `latestStateRef` by spamming
  // `state-sync` payloads on the canvas channel. The validator runs on
  // every incoming `state-sync`, so dropping them here is the cheapest
  // possible defense (no React commit, no ref-write, no memory growth).
  const room = useRoom<unknown>(toolId, roomId, null, {
    validateState: (_raw): _raw is unknown => false,
  });
  const upsertMany = useWorkspaceStore((s) => s.upsertWhiteboardObjects);
  const removeMany = useWorkspaceStore((s) => s.removeWhiteboardObjects);
  const [remoteFocus, setRemoteFocus] = useState<FocusBroadcast | null>(null);

  // R11-fix: stateful diffing baseline. Previously this was a plain
  // Map rebuilt on every broadcast (full O(N) per send); the `Differ`
  // maintains its own incremental baseline so the hot path is O(mutations).
  // The differ's reset(initial) is also used for echo-suppression in the
  // inbound flush: setting the baseline to the post-merge state means
  // the listener's next diff against the freshly-written workspace
  // returns empty (no echo loop).
  const differRef = useRef<Differ | null>(null);
  if (differRef.current === null) differRef.current = createDiffer();
  // What this client just changed, until its teammates have surely seen it.
  const [recentEdits] = useState(createRecentEdits);
  // What was deleted from this board, for a teammate who was away then: kept
  // for each board opened, as they may still be away when this one is again.
  const [deletedByBoard] = useState(() => new Map<string, DeletedObjects>());
  const deleted = deletedByBoard.get(boardId) ?? createDeletedObjects();
  deletedByBoard.set(boardId, deleted);

  // Stash the latest room in a ref so the effect doesn't have to
  // depend on it. `useRoom` returns a NEW object every render — passing
  // `room` directly in the deps list re-mounts the subscription on
  // every parent re-render (every keystroke, every cursor move), which
  // tears down the Supabase listeners and re-creates them. By reading
  // through a ref, the effect only re-runs when the *roomId* or
  // *boardId* actually change.
  const roomRef = useRef(room);
  roomRef.current = room;

  // R11-fix: authoritative boardId for the board-switch latch in
  // `sendNow`. A pendingTimer scheduled mid-edit on board A whose timer
  // callback has already entered the macrotask queue at the moment of
  // board switch could fire AFTER cleanup runs, broadcasting B's
  // current objects to A's room. The latch in `sendNow` reads this ref
  // and bails when the boardId has moved on.
  const currentBoardIdRef = useRef(boardId);
  currentBoardIdRef.current = boardId;

  // True while an inbound flush writes the store. Those writes are the
  // room's: the outbound listener never sends them back (the flush
  // settles them into the differ's baseline), and a local change still
  // waiting out the gap between patches keeps its timer.
  const applyingInboundRef = useRef(false);

  // Sends what the differ holds unsent, now or at the end of the gap
  // between patches, as a local change would be (the outbound effect sets
  // it while it runs). The inbound flush calls it when its settle left a
  // write of its own to send: a reveal it kept over a teammate's later
  // copy, which no change of mine may be waiting to carry.
  const sendSoonRef = useRef<(() => void) | null>(null);

  // A join: whether this board has come yet (state for the page, a ref
  // for the handlers), and when it was last asked for.
  const joinRef = useRef(join);
  joinRef.current = join;
  const [synced, setSynced] = useState(false);
  const syncedRef = useRef(false);
  const lastAskedRef = useRef(0);
  const markSynced = useCallback(() => {
    // Only a join waits for its board.
    if (syncedRef.current || !joinRef.current) return;
    syncedRef.current = true;
    setSynced(true);
  }, []);
  useEffect(() => {
    syncedRef.current = false;
    lastAskedRef.current = 0;
    setSynced(false);
  }, [boardId]);
  /** Asks the room for the board (a join) or its session record. */
  const askRoom = useCallback(() => {
    lastAskedRef.current = Date.now();
    const req: WhiteboardRequest = joinRef.current
      ? { ids: [], by: roomRef.current.userId, all: true }
      : { ids: [], by: roomRef.current.userId, session: true };
    roomRef.current.broadcast("whiteboard:request", req);
  }, []);

  // Subscribe to peer patches / heartbeats / requests. The effect only
  // mounts on board / room changes — we read the current room handle
  // via roomRef inside callbacks.
  useEffect(() => {
    if (!roomId || room.isLocalOnly) return;
    // Pending drift-recovery requests we've scheduled but not yet sent.
    // Keyed by object id. If we observe a peer ask for the same id
    // before our timer fires, we cancel — avoids the thundering-herd
    // of N peers all requesting the same drifted ids.
    const pendingDriftIds = new Set<string>();
    let driftTimer: ReturnType<typeof setTimeout> | null = null;

    // Dedicated dedup ring for inbound `whiteboard:activity`. Sized
    // independently of the visible activity log so a buffered/retransmitted
    // broadcast that arrives after the rolling log has rotated past its
    // id still gets deduped. Cleared on cleanup with the rest of the
    // effect-scoped state.
    const seenActivityIds = new Set<string>();
    const seenActivityOrder: string[] = [];

    // ─── Inbound-patch coalescer ──────────────────────────────────────
    // Each incoming `whiteboard:patch` triggers an `applyPatch` against
    // the live local list (a Map rebuild over up to 1000 objects) plus a
    // pair of workspace-store mutations (each a full React re-render of
    // every workspace-store subscriber). With 5 peers each broadcasting
    // at the 10 patches/sec ceiling, that's 50 patch-applies/sec → 50
    // store re-renders/sec.
    //
    // We instead queue incoming patches into a buffer and flush via
    // rAF (≤60 Hz, naturally aligned to render cadence) — multiple
    // patches landing in the same frame are merged before they touch
    // the store, so even 5 peers contribute at most ONE store mutation
    // per frame regardless of inbound rate. LWW semantics survive
    // because `applyPatch` is order-independent in its result (the
    // higher version wins regardless of arrival order).
    const inboundQueue: WhiteboardPatch[] = [];
    let flushRaf: ReturnType<typeof requestAnimationFrame> | null = null;
    // The ballots each vote held before a peer's new round cleared them
    // here, so an undone "New round" can bring back what this screen saw
    // (diff-sync's PriorBallots). Kept for this board's session.
    const priorBallots = new Map<string, Record<string, string>>();

    // ─── A join's answer: one peer's ───────────────────────────────────
    // Each part waits its delay (session's answerDelayMs: the same for
    // the pair every time, facilitators first), and is held if another
    // peer's answer for the same requester shows up first. A requester
    // gets one at most every ANSWER_EVERY_MS.
    const answerTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const answeredAt = new Map<string, number>();
    const answerKey = (requester: string, part: AnswerPart) => `${part}\u0000${requester}`;
    // Objects someone asked for, in messages a live room carries: the notes
    // at once, then each run of pictures a moment after the one before it.
    const pictureTimers = new Set<ReturnType<typeof setTimeout>>();
    const sendRuns = (
      objects: readonly WhiteboardObject[],
      rest: Omit<WhiteboardPatch, "upserted">
    ) => {
      let later = 0;
      for (const run of wireRuns(sendable(objects), JOIN_CHUNK)) {
        const send = () => {
          const patch: WhiteboardPatch = { ...rest, upserted: run.objects };
          roomRef.current.broadcast("whiteboard:patch", patch);
        };
        if (!run.pictures) {
          send();
          continue;
        }
        const timer = setTimeout(() => {
          pictureTimers.delete(timer);
          send();
        }, later);
        pictureTimers.add(timer);
        later += PICTURE_GAP_MS;
      }
    };
    /** Tells the room again of the deletions of `ids` (every one known, to a joiner). */
    const sendRemovals = (ids?: readonly string[], joiner?: string) => {
      const here = new Set(boardSlice(boardId).map((o) => o.id));
      const gone = deleted.tombstones(ids).filter((o) => !here.has(o.id));
      for (const patch of removalPatches(gone, roomRef.current.userId)) {
        if (joiner !== undefined) patch.for = joiner;
        roomRef.current.broadcast("whiteboard:patch", patch);
      }
    };
    // A peer back from being away still has what was deleted meanwhile: one
    // of the others says so, after a random moment, as for a drift request.
    const leftOver = new Set<string>();
    let leftOverTimer: ReturnType<typeof setTimeout> | null = null;
    const removeAgain = (ids: readonly string[]) => {
      for (const id of ids) leftOver.add(id);
      if (leftOver.size === 0 || leftOverTimer !== null) return;
      leftOverTimer = setTimeout(
        () => {
          leftOverTimer = null;
          const still = Array.from(leftOver);
          leftOver.clear();
          sendRemovals(still);
        },
        Math.floor(Math.random() * DRIFT_REQUEST_JITTER_MS)
      );
    };
    const holdAnswer = (requester: string, part: AnswerPart) => {
      const key = answerKey(requester, part);
      const timer = answerTimers.get(key);
      if (timer === undefined) return;
      clearTimeout(timer);
      answerTimers.delete(key);
    };
    const sendAnswer = (requester: string, part: AnswerPart) => {
      const me = roomRef.current.userId;
      if (part === "session") {
        const st = useBoardSessionStore.getState();
        if (st.boardId !== boardId || !st.session) return;
        const session = sessionForWire(st.session, st.timerAnchor, Date.now());
        const msg: SessionMessage = { session, by: me, for: requester };
        roomRef.current.broadcast("whiteboard:session", msg);
        return;
      }
      // The board as this peer has it, in runs; an empty board is one
      // empty run, which still tells the joiner it has come. What came in
      // and waits for a frame goes on it first: a tab in the background
      // gets no frames, and would hand on what has since been deleted.
      flushInbound();
      const list = boardSlice(boardId);
      // A guest whose own board hasn't come yet, and that holds nothing,
      // has nothing to hand on: its empty board would tell the joiner its
      // board had come, and hold the answer of a peer that has it. What it
      // does hold is its own (any peer's object would have brought its
      // board), so a guest that came first answers the next with its notes.
      if (joinRef.current && !syncedRef.current && list.length === 0) return;
      const at = new Date().toISOString();
      const wire = forWire(list, me);
      sendRuns(wire, { removed: [], by: me, at, for: requester });
      // One coming back may hold what was deleted while it was away, and a
      // viewer sends no heartbeat to show it.
      sendRemovals(undefined, requester);
    };
    const scheduleAnswer = (requester: string, part: AnswerPart) => {
      const key = answerKey(requester, part);
      if (answerTimers.has(key)) return;
      const last = answeredAt.get(key);
      if (last !== undefined && Date.now() - last < ANSWER_EVERY_MS) return;
      const me = roomRef.current.userId;
      const st = useBoardSessionStore.getState();
      const facilitator = st.boardId === boardId && isFacilitator(st.session, me, st.anchorOwnerId);
      answerTimers.set(
        key,
        setTimeout(
          () => {
            answerTimers.delete(key);
            answeredAt.set(key, Date.now());
            sendAnswer(requester, part);
          },
          answerDelayMs(me, requester, facilitator)
        )
      );
    };
    /** A guest still waiting for its board asks again, as someone shows up. */
    const askAgain = () => {
      if (!joinRef.current || syncedRef.current) return;
      if (Date.now() - lastAskedRef.current < REJOIN_EVERY_MS) return;
      askRoom();
    };
    // A vote in a join's answer: the joiner took only the answering
    // peer's own ballot from it (diff-sync takes nothing else from a
    // sender on a vote it hasn't seen), and its version already matches
    // every heartbeat, so no drift request would bring the rest. It asks
    // for the votes with a plain request, which every editor answers,
    // old clients too, each with its copy and so its own ballot, as the
    // heartbeat's drift requests did before joins.
    const ballotAsk = new Set<string>();
    let ballotTimer: ReturnType<typeof setTimeout> | null = null;
    const askForBallots = (votes: readonly WhiteboardObject[]) => {
      for (const o of votes) ballotAsk.add(o.id);
      if (ballotAsk.size === 0 || ballotTimer !== null) return;
      ballotTimer = setTimeout(() => {
        ballotTimer = null;
        const ids = Array.from(ballotAsk);
        ballotAsk.clear();
        const req: WhiteboardRequest = { ids, by: roomRef.current.userId };
        roomRef.current.broadcast("whiteboard:request", req);
      }, BALLOT_ASK_MS);
    };

    const flushInbound = () => {
      flushRaf = null;
      if (inboundQueue.length === 0) return;
      const batch = inboundQueue.splice(0, inboundQueue.length);
      // What a backup restored here brought back stays, though a teammate's
      // open page remembers its deletion: it goes on from the version it was
      // deleted at, which tells everyone it is back. A guest's old copy of
      // somebody else's board doesn't.
      const restoredAt = joinRef.current || readOnly ? null : readLastRestoreAt();
      const back = restoredAt ? deletedBefore(boardSlice(boardId), batch, restoredAt) : [];
      if (back.length > 0) {
        for (const last of back) deleted.note(last);
        upsertMany(deleted.lifted(boardSlice(boardId)));
      }
      // Snapshot the live list ONCE and fold every queued patch into it.
      // The per-patch board-filter + boardId guard already ran on
      // ingest; here we just apply the merge. Each patch keeps its own
      // `by` for applyPatch's removal-permission check.
      const before = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId
      );
      const merge = mergeInbound(before, batch, priorBallots, deleted);
      const toRemove = merge.removed;
      if (!readOnly) removeAgain(merge.leftOver);
      // My private notes keep their words here, a teammate's keep none
      // (lib/whiteboard/private-writing): a guest's own come from its
      // stash after a reload.
      const me = roomRef.current.userId;
      let stash: ReturnType<typeof readPrivateStash> | null = null;
      const toUpsert = guardInbound(
        merge.upserted,
        new Map(before.map((o) => [o.id, o])),
        me,
        (id) => {
          stash ??= readPrivateStash(boardId, me);
          return stash[id];
        }
      );
      // Suppress the echo: the outbound listener leaves these writes
      // alone (applyingInboundRef), and the differ's baseline takes what
      // they changed as sent. `removeWhiteboardObjects` CASCADES (drops
      // connectors pointing at a removed id, version-bumps + clears
      // frameId on a removed frame's children), so the post-mutation
      // store state is NOT `merged`: baselining on `merged` let the
      // outbound diff see those cascade effects and re-broadcast them —
      // defeating echo suppression and, for a connector the local peer
      // doesn't "own", diverging state when the re-broadcast removal is
      // dropped by peers' ownership check. So the baseline settles from
      // the ACTUAL post-mutation board slice, and only for what these
      // writes changed: a local change still waiting out the gap
      // between patches goes when its timer fires (Differ.settle).
      applyingInboundRef.current = true;
      try {
        if (toUpsert.length > 0) upsertMany(toUpsert);
        if (toRemove.length > 0) removeMany(toRemove);
      } finally {
        applyingInboundRef.current = false;
      }
      const after = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId
      );
      // What I changed that a teammate's newer copy hadn't got yet: theirs
      // with mine kept, to go back as my next change (recent-edits). A
      // change of mine still waiting out the gap counts as one just made.
      const now = Date.now();
      const localById = new Map(before.map((o) => [o.id, o]));
      const kept: WhiteboardObject[] = [];
      for (const o of readOnly ? [] : toUpsert) {
        const local = localById.get(o.id);
        const told = differRef.current?.told(o.id);
        if (local && told && told.version !== local.version) recentEdits.note(told, local, now);
        const mine = recentEdits.keep(o, local, now);
        if (mine) kept.push(bumpVersion(mine, me));
      }
      const unsent = differRef.current?.settle(before, after, toUpsert) === true;
      // Teammates' changes, cascades too, for the undo to keep
      // (lib/whiteboard/remote-changes). Who: a written object's carrier
      // (applyPatch stamps it as updatedBy), a removal's sender, or the
      // batch's one sender for what a cascade moved. A reveal kept over a
      // teammate's later copy took nothing of theirs (keptReveal): it isn't
      // noted, so it never holds my undo of the Reveal back as theirs.
      const senders = new Set(batch.map((p) => p.by));
      const only = senders.size === 1 ? batch[0].by : undefined;
      const written = new Set(toUpsert.map((o) => o.id));
      const changes = boardChanges(before, after, (id, now) => {
        if (now && written.has(id)) return now.updatedBy ?? only;
        for (let i = batch.length - 1; i >= 0; i--) {
          if (batch[i].removed.includes(id)) return batch[i].by;
        }
        return only;
      }).filter((c) => !(c.before && c.after && keptReveal(c.before, c.after)));
      noteRemoteChange({ boardId, changes });
      if (kept.length > 0) upsertMany(kept);
      if (unsent) sendSoonRef.current?.();
    };

    /** The picture of an object here, or of one that came and is still to be merged. */
    const pictureHere = (id: string): string | undefined => {
      for (let i = inboundQueue.length - 1; i >= 0; i--) {
        const o = inboundQueue[i].upserted.find((u) => u.id === id);
        if (o?.type === "image") return o.src;
      }
      const o = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((x) => x.id === id);
      return o?.type === "image" ? o.src : undefined;
    };

    const offPatch = roomRef.current.subscribeToEvent("whiteboard:patch", (raw) => {
      const patch = readPatch(raw);
      if (!patch) return;
      const me = roomRef.current.userId;
      if (patch.by === me) return;
      // A join's answer: the other peers hold theirs, and for its joiner
      // the board has come (an empty board too).
      if (patch.for !== undefined) {
        holdAnswer(patch.for, "objects");
        if (patch.for === me) markSynced();
      }
      // R10: if the local user (or a peer) deleted this board, drop
      // inbound patches for it. Without this, a still-alive peer
      // patch could re-upsert objects whose board no longer exists,
      // partially undoing the deletion and leaving zombie objects
      // with dead boardId.
      const liveBoards = useWorkspaceStore.getState().whiteboards ?? [];
      if (!liveBoards.some((b) => b.id === boardId)) return;
      // Filter to objects belonging to *this* board.
      const upserted = patch.upserted.filter((o) => o.boardId === boardId);
      if (patch.moved && patch.moved.length > 0) {
        upserted.push(
          ...withPictures(
            patch.moved.filter((m) => m.boardId === boardId),
            pictureHere
          )
        );
      }
      const removed = patch.removed;
      if (upserted.length === 0 && removed.length === 0) return;
      if (upserted.length > 0) markSynced();
      if (patch.for === me && removed.length === 0) {
        askForBallots(upserted.filter((o) => o.type === "voting"));
      }
      // Someone else has just told whoever still had these.
      for (const id of removed) leftOver.delete(id);
      // A peer claimed these ids — if we have pending requests for any
      // of them, the upcoming patch makes the request redundant.
      for (const o of upserted) pendingDriftIds.delete(o.id);
      // Queue + schedule the flush. The same rAF will drain everything
      // that lands in the next frame window — across all 5 peers, a
      // single 16 ms window can absorb their entire combined rate.
      inboundQueue.push({ ...patch, upserted });
      if (flushRaf === null) {
        // requestAnimationFrame is undefined during SSR / Jest — fall
        // back to a microtask boundary so tests still flush deterministically.
        flushRaf =
          typeof requestAnimationFrame !== "undefined"
            ? requestAnimationFrame(flushInbound)
            : (Promise.resolve().then(flushInbound),
              1 as unknown as ReturnType<typeof requestAnimationFrame>);
      }
    });

    const offHeartbeat = roomRef.current.subscribeToEvent("whiteboard:heartbeat", (raw) => {
      if (!isValidHeartbeat(raw)) return;
      const hb = raw;
      const me = roomRef.current.userId;
      if (hb.by === me) return;
      askAgain();
      const localObjects = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId
      );
      const needed = detectDrift(localObjects, hb);
      if (needed.length === 0) return;
      // Defer the request by a random 0..DRIFT_REQUEST_JITTER_MS so
      // we can cancel if another peer asks first. The cancellation
      // happens via the `pendingDriftIds.delete` calls in the
      // patch/request handlers — any concurrent observation that the
      // ids are in flight zeroes our queue. Without jitter, N peers
      // see the same heartbeat at ~the same instant and all send the
      // same request, flooding the channel.
      for (const id of needed) pendingDriftIds.add(id);
      if (driftTimer !== null) return; // batch with the pending timer
      driftTimer = setTimeout(
        () => {
          driftTimer = null;
          const ids = Array.from(pendingDriftIds);
          pendingDriftIds.clear();
          if (ids.length === 0) return;
          const req: WhiteboardRequest = { ids, by: roomRef.current.userId };
          roomRef.current.broadcast("whiteboard:request", req);
        },
        Math.floor(Math.random() * DRIFT_REQUEST_JITTER_MS)
      );
    });

    const offRequest = roomRef.current.subscribeToEvent("whiteboard:request", (raw) => {
      if (!isValidRequest(raw)) return;
      const req = raw;
      const me = roomRef.current.userId;
      if (req.by === me) return;
      // Suppress our pending requests for these ids — the answer is
      // about to come back from whichever peer responds.
      for (const id of req.ids) pendingDriftIds.delete(id);
      // A join, or the owner back in a live room, asks for the session
      // record: one peer answers, a viewer too (it is no board object).
      // Only the record goes out ahead of the gate below.
      if (req.all === true || req.session === true) scheduleAnswer(req.by, "session");
      // Read-only viewers must not answer drift requests. A viewer
      // could otherwise broadcast a `whiteboard:patch` carrying
      // version-bumped objects from devtools-tampered local state and
      // editors would accept them via LWW. The heartbeat is already
      // gated above; this is the other half of the same escalation.
      if (readOnly) return;
      // A join takes the whole board, from one peer.
      if (req.all === true) scheduleAnswer(req.by, "objects");
      // As the board is now, what waits for a frame included (sendAnswer).
      if (req.ids.length > 0) flushInbound();
      const requested = new Set(req.ids);
      const have = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId && requested.has(o.id)
      );
      if (have.length !== 0) {
        sendRuns(forWire(have, me), { removed: [], by: me, at: new Date().toISOString() });
      }
      // A request for the session record alone wants nothing else.
      if (req.ids.length === 0 && req.all !== true) return;
      // Bootstrap the requester's activity stream. A guest who joined
      // mid-session has an empty local log; without this they'd never
      // see entries created before they arrived. We piggyback on the
      // existing drift-recovery request rather than introducing a new
      // event type. Receiver dedups by id so re-delivering events the
      // requester already has is harmless.
      const recentActivity = (useWorkspaceStore.getState().whiteboardActivityLog ?? [])
        .filter((e) => e.boardId === boardId)
        .slice(-ACTIVITY_BOOTSTRAP_MAX);
      const board = boardSlice(boardId);
      for (const ev of recentActivity) {
        roomRef.current.broadcast("whiteboard:activity", activityForWire(ev, board, me));
      }
    });

    // ─── whiteboard:focus — "Bring everyone to me" / "Spotlight" ───
    // Host emits a focus rect; peers either snap their camera (kind
    // === "snap") or render a dimmed spotlight overlay (kind ===
    // "spotlight"). Spotlight auto-clears at `expiresAt`.
    const offFocus = roomRef.current.subscribeToEvent("whiteboard:focus", (raw) => {
      if (!isValidFocus(raw)) return;
      const me = roomRef.current.userId;
      if (raw.by === me) return; // ignore our own echo
      setRemoteFocus(raw);
    });

    // ─── whiteboard:activity — peer activity-log fan-out ───────────
    // The activity log (`whiteboardActivityLog`) is rendered by the
    // owner's ActivityStream panel. Without this fan-out, the owner
    // sees only their own log entries — guest edits land via patch
    // but no "Alice added 1 sticky" line ever appears. We append the
    // received event to OUR local log; we never re-broadcast (the
    // sender already broadcast it once).
    //
    // Dedup by event id via the dedicated `seenActivityIds` ring sized
    // independently of the visible activity log. The rolling log can
    // rotate past the id of a buffered/retransmitted broadcast; the
    // ring guards against (a) Supabase reconnect re-delivery,
    // (b) a future broadcast.self change that would loop sender
    // broadcasts back, and (c) the activity-bootstrap fan-out on
    // `whiteboard:request` re-delivering recent events.
    // `appendWhiteboardActivity` in the workspace store does NOT
    // dedup by id — it just appends — so the guard lives here.
    // ─── whiteboard:session — the board session record ──────────────
    // Taken if it beats ours and its sender may make it (session-store's
    // receiveBoardSession); the owner sends its own again over one it
    // rejects. A join's answer holds the other peers' own.
    const offSession = roomRef.current.subscribeToEvent("whiteboard:session", (raw) => {
      const msg = readSessionMessage(raw, boardId);
      if (!msg) return;
      if (msg.for !== undefined) holdAnswer(msg.for, "session");
      if (useBoardSessionStore.getState().boardId !== boardId) return;
      if (receiveBoardSession(msg.session, msg.by) === "rejected") {
        reassertBoardSession(msg.session, msg.by);
      }
      if (msg.by !== roomRef.current.userId) askAgain();
    });

    const offActivity = roomRef.current.subscribeToEvent("whiteboard:activity", (raw) => {
      if (!isValidActivityEvent(raw)) return;
      if (raw.boardId !== boardId) return;
      if (seenActivityIds.has(raw.id)) return;
      // Soft identity-binding: if `by` is present, accept only when it
      // matches a peer currently in the presence roster. While presence
      // is still syncing (roster empty in the first frame after channel
      // mount) we accept anyway so a fast-arriving event isn't dropped
      // before peers materialise. Pre-fix events without `by` are also
      // accepted for backward compatibility — their `author` may be
      // spoofable but the field-level validator already caps length
      // and rejects bidi/control characters.
      if (raw.by !== undefined) {
        const liveMembers = roomRef.current.members;
        if (liveMembers.length > 0 && !liveMembers.some((m) => m.id === raw.by)) return;
      }
      seenActivityIds.add(raw.id);
      seenActivityOrder.push(raw.id);
      if (seenActivityOrder.length > ACTIVITY_DEDUP_RING_SIZE) {
        const evicted = seenActivityOrder.shift();
        if (evicted !== undefined) seenActivityIds.delete(evicted);
      }
      useWorkspaceStore.getState().appendWhiteboardActivity(raw);
    });

    return () => {
      offPatch();
      offHeartbeat();
      offRequest();
      offFocus();
      offSession();
      offActivity();
      if (driftTimer !== null) clearTimeout(driftTimer);
      if (ballotTimer !== null) clearTimeout(ballotTimer);
      if (leftOverTimer !== null) clearTimeout(leftOverTimer);
      answerTimers.forEach((timer) => clearTimeout(timer));
      answerTimers.clear();
      pictureTimers.forEach((timer) => clearTimeout(timer));
      pictureTimers.clear();
      // R9: cancel the pending rAF too. Previously a queued patch could
      // fire AFTER teardown, mutating `lastBroadcastRef.current` and
      // calling `useWorkspaceStore.getState()` on the wrong board.
      if (flushRaf !== null && typeof cancelAnimationFrame !== "undefined") {
        cancelAnimationFrame(flushRaf);
      }
      flushRaf = null;
      // R9: drain the queue so the captured patches don't keep alive
      // closures over the now-dead boardId / handlers.
      inboundQueue.length = 0;
    };
    // NOTE: we intentionally omit `room` from the dep list — it's a new
    // object every render. We read through roomRef.current instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, room.isLocalOnly, boardId, upsertMany, removeMany, askRoom, markSynced, deleted]);

  // Spotlight auto-clear: when `remoteFocus.expiresAt` passes, drop
  // the local state so the overlay disappears even if no follow-up
  // event arrives. Snap events don't expire (they're one-shot).
  useEffect(() => {
    if (!remoteFocus || remoteFocus.kind !== "spotlight") return;
    const ttl = (remoteFocus.expiresAt ?? Date.now()) - Date.now();
    if (ttl <= 0) {
      setRemoteFocus(null);
      return;
    }
    const h = setTimeout(() => setRemoteFocus(null), ttl);
    return () => clearTimeout(h);
  }, [remoteFocus]);

  // Public helper — wraps the broadcast event with sender stamping.
  const broadcastFocus = useCallback(
    (kind: "snap" | "spotlight", rect: { x: number; y: number; w: number; h: number }) => {
      if (!roomRef.current) return;
      // ReadOnly tier (viewer / commenter) cannot drive peer cameras.
      // Without this gate, a hostile viewer would be able to spam
      // `snap` events and lock every editor's camera onto irrelevant
      // rects — a denial-of-collaboration vector.
      if (readOnly) return;
      // Clamp the outgoing rect into the validator's accepted range so
      // a local pathological zoom (camera.zoom = 0.0005 → rect.w = size*2000)
      // doesn't produce a payload that peers reject AND wreck their
      // cameras on the way through. Width / height must stay positive
      // AND be large enough to produce a usable spotlight (a 1-unit
      // rect produces zoom ≈ viewport_size / 1 on receivers).
      const safeRect = {
        x: Math.max(-MAX_COORD, Math.min(MAX_COORD, rect.x)),
        y: Math.max(-MAX_COORD, Math.min(MAX_COORD, rect.y)),
        w: Math.max(100, Math.min(MAX_COORD, rect.w)),
        h: Math.max(100, Math.min(MAX_COORD, rect.h)),
      };
      const payload: FocusBroadcast = {
        rect: safeRect,
        by: roomRef.current.userId,
        kind,
        at: new Date().toISOString(),
        ...(kind === "spotlight" ? { expiresAt: Date.now() + 8_000 } : {}),
      };
      roomRef.current.broadcast("whiteboard:focus", payload);
    },
    [readOnly]
  );

  // Public helper — fan out a local activity-log entry to peers so
  // their own activity stream gets the same "Alice added 1 sticky"
  // line. Skipped silently when readOnly because viewers don't emit
  // mutations and therefore have nothing legitimate to log.
  const broadcastActivity = useCallback(
    (event: WhiteboardActivityEvent) => {
      if (!roomRef.current) return;
      if (readOnly) return;
      // Stamp `by` from the room's identity — don't trust the caller.
      // A buggy emit-site elsewhere (or a future code path) that ships
      // the wrong `by` would otherwise pass identity-binding gates on
      // receivers under a spoofed id.
      const me = roomRef.current.userId;
      const stamped: WhiteboardActivityEvent = { ...event, by: me };
      if (!isValidActivityEvent(stamped)) return;
      const board = event.boardId ? boardSlice(event.boardId) : [];
      roomRef.current.broadcast("whiteboard:activity", activityForWire(stamped, board, me));
    },
    [readOnly]
  );

  // Reset the broadcast snapshot whenever the active board changes.
  // Without this, switching from board A → board B leaves the snapshot
  // populated with A's objects; the next local change on B computes a
  // diff against A (every object on A appears removed, every object on
  // B appears added) and broadcasts a huge spurious patch to peers. The
  // snapshot starts as the board is: diffed against nothing, a first
  // change sent the whole board, and a first delete no removal at all,
  // so the deleted object came back with a peer's next heartbeat.
  useEffect(() => {
    differRef.current?.reset(boardSlice(boardId));
    recentEdits.clear();
  }, [boardId, recentEdits]);

  // Watch the workspace store for changes on this board; broadcast diffs.
  // We compare the `whiteboardObjects` array reference between snapshots —
  // every unrelated mutation (a story added in another tool, a member
  // joining, etc.) produces the same array reference and gets short-
  // circuited cheaply, so this listener only does real work on board
  // changes.
  //
  // Outbound broadcasts throttle: Supabase Realtime caps each room at
  // 10 events/sec by default. A 60-fps drag emitting one patch per
  // pointermove blows that budget instantly and Supabase silently drops
  // packets, leaving peers with phantom positions. We coalesce
  // outbound broadcasts via a microtask boundary plus a 100 ms minimum
  // gap — the latest snapshot wins, intermediate frames are skipped.
  // Peers see a smoother stream (and the in-flight gap is shorter than
  // human perception so the drag still looks live).
  const BROADCAST_MIN_GAP_MS = 100;
  useEffect(() => {
    if (!roomId || room.isLocalOnly) return;
    // ReadOnly tier (viewer / commenter): never broadcast local
    // mutations. Even if a UI handler bypasses its `readOnly` gate, the
    // network-side broadcast effect is silent. Receive paths still run.
    if (readOnly) return;
    // What peers are told of starts from here: the board as it is.
    differRef.current?.reset(boardSlice(boardId));
    let prevObjectsRef = useWorkspaceStore.getState().whiteboardObjects;
    let lastSentAt = 0;
    let pendingTimer: ReturnType<typeof setTimeout> | null = null;
    const sendNow = () => {
      pendingTimer = null;
      lastSentAt = Date.now();
      // R11-fix: board-switch latch. If a pendingTimer was scheduled
      // mid-edit on board A and the user switched to board B before it
      // fired, sendNow runs with closure-captured boardId === A but
      // reads the live workspace (now showing B's objects). Without
      // this guard, the timer broadcasts B-board objects under A's
      // room channel. We compare boardId against the live ref.
      if (currentBoardIdRef.current !== boardId) return;
      const state = useWorkspaceStore.getState();
      const list = (state.whiteboardObjects ?? []).filter((o) => o.boardId === boardId);
      const me = roomRef.current.userId;
      // Deleted, and put back from an older copy (an earlier version of the
      // board, a live board's card made again): it goes on from the version
      // it was deleted at, or a teammate would take it for a leftover. In a
      // moment of its own: the store is still telling of the change.
      if (deleted.lifted(list).length > 0) {
        pendingTimer = setTimeout(() => {
          pendingTimer = null;
          const lifted = deleted.lifted(boardSlice(boardId));
          if (lifted.length > 0) upsertMany(lifted);
          else sendNow();
        }, 0);
        return;
      }
      const result = differRef.current?.diff(list, me);
      if (!result || result.empty) return;
      for (const copy of result.removedCopies) deleted.note(tombstone(copy, result.value.at));
      // A removal rides with its tombstones, so it sticks on every peer
      // (diff-sync's outgoingPatches); a big one in a few patches. My
      // private notes go with no words, their tombstones too.
      const sent = new Map(result.value.upserted.map((o) => [o.id, o]));
      for (const was of result.replaced) {
        const is = sent.get(was.id);
        if (is) recentEdits.note(was, is, lastSentAt);
      }
      // A picture that only moved goes without itself, and several new ones
      // in a message each (picture-wire).
      const { whole, moved } = partMoved(sendable(result.value.upserted), result.replaced);
      if (whole.length + moved.length + result.value.removed.length === 0) return;
      const [first, ...more] = wireRuns(forWire(whole, me), MAX_PATCH_ITEMS);
      const change: WhiteboardPatch = { ...result.value, upserted: first?.objects ?? [] };
      if (moved.length > 0) change.moved = moved;
      const patches = outgoingPatches(change, forWire(result.removedCopies, me));
      for (const patch of patches) roomRef.current.broadcast("whiteboard:patch", patch);
      for (const { objects } of more) {
        const patch: WhiteboardPatch = { ...result.value, upserted: objects, removed: [] };
        roomRef.current.broadcast("whiteboard:patch", patch);
      }
      // A change that took several messages spends their share of the budget.
      lastSentAt += (patches.length - 1 + more.length) * BROADCAST_MIN_GAP_MS;
    };
    const sendSoon = () => {
      const elapsed = Date.now() - lastSentAt;
      if (elapsed >= BROADCAST_MIN_GAP_MS) {
        sendNow();
      } else if (pendingTimer === null) {
        pendingTimer = setTimeout(sendNow, BROADCAST_MIN_GAP_MS - elapsed);
      }
    };
    sendSoonRef.current = sendSoon;
    const unsub = useWorkspaceStore.subscribe((state) => {
      if (state.whiteboardObjects === prevObjectsRef) return;
      prevObjectsRef = state.whiteboardObjects;
      // The room's own writes (an inbound flush) are settled there, never
      // sent back; a change of mine still waiting has its timer already.
      if (applyingInboundRef.current) return;
      sendSoon();
    });
    return () => {
      unsub();
      if (sendSoonRef.current === sendSoon) sendSoonRef.current = null;
      if (pendingTimer !== null) clearTimeout(pendingTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, room.isLocalOnly, boardId, readOnly]);

  // Periodic heartbeat — only when actually connected AND tab is visible.
  // When the user backgrounds the tab (Cmd-Tab away), the heartbeat
  // continues firing every 10 s — wasting bandwidth and quota for no
  // benefit (cursor/selection aren't moving). We listen to
  // visibilitychange and skip ticks while hidden; on becoming visible
  // we fire a fresh tick immediately so peers learn what we have.
  useEffect(() => {
    if (!roomId || room.isLocalOnly || !room.isConnected) return;
    // Read-only viewers MUST NOT participate in the drift-sync protocol.
    // The heartbeat broadcasts `{ id → version }` for every local object;
    // peers then ASK for items where the viewer's version is newer (via
    // `whiteboard:request`), and we answer at line 361 with a
    // `whiteboard:patch` — neither path checks `readOnly`. A viewer who
    // mutates their local store in devtools (bumping a version) can use
    // that to write back to editors via LWW. Gating heartbeat + request
    // response at the source closes the escalation entirely; the patch
    // INGEST side is already guarded elsewhere, but a defence-in-depth
    // editor still rejects writes from viewers.
    if (readOnly) return;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      if (typeof document !== "undefined" && document.hidden) return;
      // What isn't sent isn't listed: they'd ask for it for ever.
      const list = sendable(boardSlice(boardId));
      // Versions only, but through the wire's one way out all the same.
      const me = roomRef.current.userId;
      roomRef.current.broadcast("whiteboard:heartbeat", buildHeartbeat(forWire(list, me), me));
    };
    tick();
    const handle = setInterval(tick, HEARTBEAT_MS);
    const onVisible = () => {
      if (typeof document !== "undefined" && !document.hidden) tick();
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisible);
    }
    return () => {
      stopped = true;
      clearInterval(handle);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisible);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, room.isLocalOnly, room.isConnected, boardId, readOnly]);

  // ─── The board session's sends ─────────────────────────────────────
  // Whether the board's session is open here (the board opens it,
  // useBoardSessionHost), and whether this client runs the board.
  const sessionOpen = useBoardSessionStore((s) => s.boardId === boardId);
  const facilitating = useBoardSessionStore(
    (s) => s.boardId === boardId && isFacilitator(s.session, room.userId, s.anchorOwnerId)
  );
  const live = !!roomId && !room.isLocalOnly && room.isConnected && sessionOpen;
  // Connected: a guest asks for the board, anyone else for the session
  // record (the owner back in a room that ran on without it).
  useEffect(() => {
    if (live) askRoom();
  }, [live, boardId, askRoom]);
  // This client's changes, as made (a viewer's too: a co-facilitator can
  // be one; only the record, never an object).
  useEffect(() => {
    if (!live) return;
    let seq = useBoardSessionStore.getState().localSeq;
    return useBoardSessionStore.subscribe((st) => {
      if (st.localSeq === seq) return;
      seq = st.localSeq;
      if (st.boardId !== boardId || !st.session) return;
      const session = sessionForWire(st.session, st.timerAnchor, Date.now());
      const msg: SessionMessage = { session, by: roomRef.current.userId };
      roomRef.current.broadcast("whiteboard:session", msg);
    });
  }, [live, boardId]);
  // A facilitator's record with every heartbeat, at once as it connects,
  // so a peer that missed a change (or just came) catches up. Each send
  // carries a running session timer's time left as it is then
  // (session-timer's sessionForWire): never this client's clock.
  useEffect(() => {
    if (!live || !facilitating) return;
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const st = useBoardSessionStore.getState();
      if (st.boardId !== boardId || !st.session) return;
      const session = sessionForWire(st.session, st.timerAnchor, Date.now());
      const msg: SessionMessage = { session, by: roomRef.current.userId };
      roomRef.current.broadcast("whiteboard:session", msg);
    };
    tick();
    const handle = setInterval(tick, HEARTBEAT_MS);
    return () => clearInterval(handle);
  }, [live, facilitating, boardId]);

  // ─── Dot vote ballots (PR 15) ───────────────────────────────────────
  // Not behind the read-only gate: a commenter votes. What it sends is its
  // own ballot only, never an object.
  const canVoteRef = useRef(canVote);
  canVoteRef.current = canVote;
  const editsRef = useRef(!readOnly);
  editsRef.current = !readOnly;
  /** Sends this client's ballot now, or at most once a second (the heartbeat's too). */
  const sendBallotRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!roomId || room.isLocalOnly) return;
    let lastSent = 0;
    let pending: ReturnType<typeof setTimeout> | null = null;
    const answers = new Map<string, ReturnType<typeof setTimeout>>();
    const send = () => {
      pending = null;
      if (!canVoteRef.current) return;
      if (useBoardSessionStore.getState().boardId !== boardId) return;
      const ballot = myBallot(roomRef.current.userId, editsRef.current);
      if (!ballot) return;
      lastSent = Date.now();
      const msg: BallotMessage = { v: BALLOT_VERSION, ...ballot };
      roomRef.current.broadcast("whiteboard:ballot", msg);
    };
    const sendSoon = () => {
      if (pending !== null) return;
      const wait = lastSent + BALLOT_EVERY_MS - Date.now();
      if (wait <= 0) send();
      else pending = setTimeout(send, wait);
    };
    sendBallotRef.current = sendSoon;
    const offBallot = roomRef.current.subscribeToEvent("whiteboard:ballot", (raw) => {
      const msg = readBallotMessage(raw);
      if (!msg || msg.by === roomRef.current.userId) return;
      if (useBoardSessionStore.getState().boardId !== boardId) return;
      receiveBallot(msg);
    });
    // A joiner (a guest's join, anyone's session request) has no ballots:
    // each voter sends its own, once the record of the vote has gone.
    const offRequest = roomRef.current.subscribeToEvent("whiteboard:request", (raw) => {
      if (!isValidRequest(raw)) return;
      const me = roomRef.current.userId;
      if (raw.by === me || (raw.all !== true && raw.session !== true)) return;
      if (!canVoteRef.current || !currentDotVote() || answers.has(raw.by)) return;
      const delay = BALLOT_ANSWER_AFTER_MS + answerDelayMs(me, raw.by, false);
      answers.set(
        raw.by,
        setTimeout(() => {
          answers.delete(raw.by);
          sendSoon();
        }, delay)
      );
    });
    // This client's dots, as they change.
    const offMine = useDotVoteStore.subscribe((st, prev) => {
      if (st.mySeq !== prev.mySeq) sendSoon();
    });
    // A vote seen here for the first time (started here, or come in): this
    // voter's ballot goes at once, an empty one before any dot, so a
    // facilitator's "N of M voted" counts them now, not at their next
    // heartbeat. A moment on, past the task that brought the vote: one
    // started here has sent its record by then, and a ballot for a vote a
    // peer hasn't seen is dropped there. A viewer never sends.
    const offNewVote = useDotVoteStore.subscribe((st, prev) => {
      const voteId = st.voteId;
      if (voteId === null || voteId === prev.voteId) return;
      queueMicrotask(() => {
        if (!canVoteRef.current) return;
        if (useBoardSessionStore.getState().boardId !== boardId) return;
        if (useDotVoteStore.getState().voteId !== voteId) return;
        bumpMyBallot(roomRef.current.userId);
      });
    });
    return () => {
      offBallot();
      offRequest();
      offMine();
      offNewVote();
      if (pending !== null) clearTimeout(pending);
      answers.forEach((t) => clearTimeout(t));
      answers.clear();
      if (sendBallotRef.current === sendSoon) sendBallotRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, room.isLocalOnly, boardId]);
  // A voter's ballot with every heartbeat while a vote runs, so a peer
  // that missed one (or just came) catches up: an empty one too, which
  // says this voter can edit (the reveal's stamper, dot-vote's
  // chooseStamper). Skipped while the tab is hidden.
  const voteRunning = useBoardSessionStore((s) => s.boardId === boardId && !!s.session?.vote);
  useEffect(() => {
    if (!roomId || room.isLocalOnly || !room.isConnected || !voteRunning || !canVote) return;
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      sendBallotRef.current?.();
    };
    const handle = setInterval(tick, HEARTBEAT_MS);
    return () => clearInterval(handle);
  }, [roomId, room.isLocalOnly, room.isConnected, voteRunning, canVote]);

  return {
    isConnected: room.isConnected,
    userId: room.userId,
    synced: !join || !roomId || room.isLocalOnly || synced,
    broadcastFocus,
    remoteFocus,
    broadcastActivity,
  };
}
