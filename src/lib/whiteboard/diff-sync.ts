/**
 * Diff-based realtime sync for whiteboard objects.
 *
 * The existing `use-room` ships a full-state-broadcast pattern that
 * collapses for a board of 100+ objects (every move = 100 objects on
 * the wire). This module instead broadcasts only the changed objects
 * and uses a monotonic `version` field per object for last-write-wins
 * conflict resolution.
 *
 * Protocol — three broadcast event kinds on the room channel:
 *
 *   1. `whiteboard:patch`       — payload `{ added, updated, removed, by }`
 *                                 sent on every local mutation.
 *   2. `whiteboard:heartbeat`   — payload `{ versions: {id: ver} }` every
 *                                 ~10s for drift recovery. Receivers find
 *                                 IDs they're missing or stale on and
 *                                 request them via `whiteboard:request`.
 *   3. `whiteboard:request`     — payload `{ ids: string[] }`. Any peer
 *                                 that has those IDs answers with a patch.
 *
 * Conflict resolution is dead-simple LWW: keep the object with the
 * higher `version`. Concurrent edits to different objects merge cleanly;
 * concurrent edits to the *same* object resolve to whichever client wrote
 * last (the version field is bumped by the writer before broadcasting).
 *
 * Deletes stick: a peer takes a removal only from the object's maker or
 * its last writer (applyPatch), so a removal goes out with a copy of each
 * removed object one version on, in the same patch (outgoingPatches).
 * Every receiver, an old client too, takes the copy first and records
 * the sender as its last writer, then takes the removal. It's no more
 * trust than before: any editor could already move an object, then
 * delete it.
 *
 * A vote's round decides before its version does: a higher round is taken
 * over whatever a peer holds (a reset reaches everyone), a lower one never
 * (an old client, which knows no rounds, can't put an old round back).
 */

import type { WhiteboardObject, WhiteboardVoting } from "@/lib/stores/workspace-types";
import { fromBefore, tombstone, type DeletedObjects } from "./deleted-objects";
import { MAX_VERSION } from "./object-validator";
import { WIRE_CHARS, weight, type MovedPicture } from "./picture-wire";
import { mergeStamps, withStamps } from "./stamps";

export interface WhiteboardPatch {
  /** Objects fully replaced (new objects use the same array). */
  upserted: WhiteboardObject[];
  /** Object IDs deleted by the sender. */
  removed: string[];
  /** Sender user ID — used to ignore our own echoed patches. */
  by: string;
  /** ISO timestamp — used for heartbeats / drift detection. */
  at: string;
  /**
   * The joiner this answers (use-canvas-room's join: the whole board, in
   * runs): the other peers hold their own answer. Old clients ignore it.
   */
  for?: string;
  /**
   * Pictures that changed in everything but the picture, sent without it
   * (picture-wire). An old client doesn't know them: it asks for the
   * whole object at the next heartbeat.
   */
  moved?: MovedPicture[];
  /**
   * Removals told again to whoever was away (removalPatches), who keeps
   * what they changed meanwhile (applyPatch). Old clients ignore it.
   */
  again?: true;
}

export interface WhiteboardHeartbeat {
  /** Map from object ID → current version. Receivers detect drift. */
  versions: Record<string, number>;
  by: string;
  at: string;
}

export interface WhiteboardRequest {
  ids: string[];
  by: string;
  /**
   * A join (a guest opening the board): the whole board and its session
   * record, from one peer. Sent with no ids, so an old client answers
   * nothing.
   */
  all?: true;
  /** The board's session record only (the owner coming back to a live room). */
  session?: true;
}

/**
 * Compute a patch from a previous-snapshot view to a current snapshot.
 * Used by the local-change emitter to figure out what to broadcast.
 */
export function computePatch(
  prev: readonly WhiteboardObject[],
  next: readonly WhiteboardObject[],
  by: string
): WhiteboardPatch {
  const prevById = new Map(prev.map((o) => [o.id, o]));
  const nextById = new Map(next.map((o) => [o.id, o]));
  const upserted: WhiteboardObject[] = [];
  const removed: string[] = [];
  for (const o of next) {
    const before = prevById.get(o.id);
    if (!before || before.version !== o.version) upserted.push(o);
  }
  for (const id of Array.from(prevById.keys())) {
    if (!nextById.has(id)) removed.push(id);
  }
  return { upserted, removed, by, at: new Date().toISOString() };
}

/**
 * Stateful Differ — keeps a long-lived `prevById` Map across calls so
 * we don't rebuild it from the full local array on every patch.
 *
 * R10-deferred: the previous `computePatch(prev, next, by)` rebuilt
 * BOTH maps from scratch on every call. At 60fps drag broadcasts
 * over a 1000-object board, that's ~120k Map allocations per second
 * just to compute the diff. The stateful differ amortises this:
 * after the first call (initial baseline), each subsequent call
 * iterates only `next` and the running prev map, then mutates the
 * stored map to the new baseline.
 *
 * Usage in use-canvas-room.ts:
 *
 *   const differRef = useRef(createDiffer());
 *   const patch = differRef.current.diff(currentObjects, userId);
 *   if (!patch.empty) broadcast(patch.value);
 *
 * The first call sees an empty prev → everything is "upserted" once;
 * subsequent calls send only deltas.
 */
export interface Differ {
  /**
   * Compute the patch from the last-seen state to `next`. Returns
   * `{ empty: true }` when nothing changed (avoids broadcasting a no-op
   * patch that just stamps `at` and `by`). Otherwise advances the
   * internal baseline to `next` automatically. `removedCopies`: the
   * baseline's copy of each removed object, for the removal's tombstones
   * (outgoingPatches). `replaced`: its copy of each changed one, which is
   * what teammates had until now (recent-edits).
   */
  diff(
    next: readonly WhiteboardObject[],
    by: string
  ):
    | { empty: true }
    | {
        empty: false;
        value: WhiteboardPatch;
        removedCopies: WhiteboardObject[];
        replaced: WhiteboardObject[];
      };
  /** An object as teammates were last told of it. */
  told(id: string): WhiteboardObject | undefined;
  /** Reset the baseline — call on boardId change so the new board's
   *  initial state isn't diffed against the old board's. */
  reset(initial?: readonly WhiteboardObject[]): void;
  /**
   * Take what an inbound merge changed as sent (the room's echo
   * suppression): `before` and `after` are the board around the merge's
   * writes, `incoming` the copies it wrote. An object the merge removed
   * leaves the baseline; one it wrote takes `after`'s copy, as does one
   * its removals cascaded to (a connector, a frame's child) unless a
   * local change to it is still waiting to go, which then goes with the
   * cascade in it; an open vote the merge wrote with a teammate's ballot
   * and my waiting one goes again too, as does a reveal the merge kept
   * over a teammate's later copy (keptReveal). Everything else keeps its
   * baseline, so a local change made inside the room's gap between
   * patches still goes out: a reset to the whole board here took it as
   * sent, and peers got it only from a heartbeat's drift request. Returns
   * whether it left any of the merge's writes for the next diff: a kept
   * reveal may have no send of mine waiting to carry it, so the room
   * then sends.
   */
  settle(
    before: readonly WhiteboardObject[],
    after: readonly WhiteboardObject[],
    incoming: readonly WhiteboardObject[]
  ): boolean;
  /** Read-only view for debugging / heartbeat sampling. */
  size(): number;
}

export function createDiffer(initial: readonly WhiteboardObject[] = []): Differ {
  const prevById = new Map(initial.map((o) => [o.id, o]));
  return {
    diff(next, by) {
      const upserted: WhiteboardObject[] = [];
      const removed: string[] = [];
      const removedCopies: WhiteboardObject[] = [];
      const replaced: WhiteboardObject[] = [];
      const nextIds = new Set<string>();
      for (const o of next) {
        nextIds.add(o.id);
        const before = prevById.get(o.id);
        if (before && before.version === o.version) continue;
        upserted.push(o);
        if (before) replaced.push(before);
      }
      // Find removed by walking prevById (smaller-side iteration; with
      // mostly-stable IDs `prevById.size` ~= `next.length`, so this is
      // O(N) in board size but O(mutations) per call after the first).
      // Use forEach for older lib-es targets that don't support
      // iterator-spread without downlevelIteration.
      prevById.forEach((copy, id) => {
        if (nextIds.has(id)) return;
        removed.push(id);
        removedCopies.push(copy);
      });
      if (upserted.length === 0 && removed.length === 0) return { empty: true };
      // R11-fix: advance the baseline INCREMENTALLY instead of rebuilding
      // the entire Map. The previous `new Map(next.map(...))` was O(N) on
      // every call — defeating the differ's promise of O(mutations).
      // Now: only touch the slots that actually changed. Shallow-copy
      // upserted objects so a downstream in-place mutation of `next`
      // cannot corrupt our baseline (defensive against callers that
      // bend the immutable contract).
      for (const o of upserted) prevById.set(o.id, { ...o });
      for (const id of removed) prevById.delete(id);
      return {
        empty: false,
        value: { upserted, removed, by, at: new Date().toISOString() },
        removedCopies,
        replaced,
      };
    },
    told: (id) => prevById.get(id),
    reset(initial) {
      prevById.clear();
      if (initial) for (const o of initial) prevById.set(o.id, { ...o });
    },
    settle(before, after, incoming) {
      const was = new Map(before.map((o) => [o.id, o]));
      const now = new Map(after.map((o) => [o.id, o]));
      const written = new Set(incoming);
      let unsent = false;
      was.forEach((o, id) => {
        if (!now.has(id)) prevById.delete(id);
      });
      now.forEach((o, id) => {
        const old = was.get(id);
        // The store keeps an object it didn't write as it was.
        if (old === o) return;
        // My reveal kept over a teammate's later copy, one version past
        // it (mergeVoting): that version is this peer's own, and a peer
        // holding the later copy takes the reveal only from it. It goes.
        if (old !== undefined && keptReveal(old, o)) {
          unsent = true;
          return;
        }
        // A cascade's change goes too if mine to it hasn't yet; so does a
        // vote whose teammate's ballot merged in with mine still waiting
        // (mergeVoting keeps my slot): a receiver takes only my slot from
        // it. A revealed vote's tally is frozen, so it stays settled. A
        // stamp of mine still waiting is in the merge too (stamps.ts), and
        // the teammate's copy that won hasn't got it.
        if (!written.has(o) || openVoteMerge(old, o) || (old?.stamps && o.stamps)) {
          const base = prevById.get(id);
          if (old && (base === undefined || base.version !== old.version)) {
            unsent = true;
            return;
          }
        }
        prevById.set(id, { ...o });
      });
      return unsent;
    },
    size() {
      return prevById.size;
    },
  };
}

/**
 * A revealed vote a merge kept as it was and only moved on a version
 * (mergeVoting: a teammate's later copy came in unrevealed). `before` and
 * `after` are this peer's copies around the merge. It's this peer's to
 * send (Differ.settle), and no teammate's change (the canvas room's undo
 * notes): nothing of theirs went into it but their stamps, which merge
 * whichever copy wins and which an undo leaves as they are (stamps.ts).
 */
export function keptReveal(before: WhiteboardObject, after: WhiteboardObject): boolean {
  if (before.type !== "voting" || after.type !== "voting") return false;
  if (!before.revealed || !after.revealed || after.version <= before.version) return false;
  return sameButVersionAndStamps(before, after);
}

/** Two copies of an object alike in every field but their version and stamps. */
function sameButVersionAndStamps(a: WhiteboardObject, b: WhiteboardObject): boolean {
  const x = a as unknown as Record<string, unknown>;
  const y = b as unknown as Record<string, unknown>;
  return Object.keys(x)
    .concat(Object.keys(y))
    .every(
      (k) =>
        k === "version" ||
        k === "stamps" ||
        x[k] === y[k] ||
        JSON.stringify(x[k]) === JSON.stringify(y[k])
    );
}

/** A vote merged over another in the same round, neither revealed: its ballots are each voter's own (mergeVoting). */
function openVoteMerge(old: WhiteboardObject | undefined, merged: WhiteboardObject): boolean {
  return (
    old?.type === "voting" &&
    merged.type === "voting" &&
    !old.revealed &&
    !merged.revealed &&
    voteRound(old) === voteRound(merged)
  );
}

/** Most objects, and most removed ids, one patch may carry: a receiver drops a bigger one whole (use-canvas-room's isValidPatch). */
export const MAX_PATCH_ITEMS = 5_000;

/** Most ids one removal patch carries, each with its tombstone beside it. */
export const REMOVAL_CHUNK = 2_000;

/**
 * What to broadcast for a local change (`patch`, from Differ.diff): as it
 * is when it removes nothing. A removal goes with its tombstones (the
 * baseline's `removedCopies`, one version on) in the same patch, so a
 * receiver, old or new, upserts them first and then takes the removal
 * from their now last writer: a teammate's delete sticks. Removals go in
 * patches of at most REMOVAL_CHUNK ids and WIRE_CHARS, the most a room's
 * message carries; the change's other objects lead the first, or go alone
 * first when there's no room beside them.
 */
export function outgoingPatches(
  patch: WhiteboardPatch,
  removedCopies: readonly WhiteboardObject[]
): WhiteboardPatch[] {
  if (patch.removed.length === 0) return [patch];
  return withTombstones(
    patch,
    removedCopies.map((o) => tombstone(o, patch.at))
  );
}

/** Tells a peer that was away of deletions it missed: the removal of each of `tombstones`, again. */
export function removalPatches(
  tombstones: readonly WhiteboardObject[],
  by: string
): WhiteboardPatch[] {
  if (tombstones.length === 0) return [];
  const removed = tombstones.map((o) => o.id);
  const at = new Date().toISOString();
  return withTombstones({ upserted: [], removed, by, at, again: true }, tombstones);
}

/** `patch` in messages a room carries, each removal with its tombstone beside it. */
function withTombstones(
  patch: WhiteboardPatch,
  tombstones: readonly WhiteboardObject[]
): WhiteboardPatch[] {
  const lastById = new Map(tombstones.map((o) => [o.id, o]));
  const out: WhiteboardPatch[] = [];
  const { moved, ...rest } = patch;
  let next: WhiteboardPatch = { ...patch, upserted: patch.upserted.slice(), removed: [] };
  let size = patch.upserted.reduce((n, o) => n + weight(o), JSON.stringify(moved ?? []).length);
  for (const id of patch.removed) {
    const last = lastById.get(id);
    const w = id.length + 3 + (last ? weight(last) : 0);
    const full =
      next.removed.length >= REMOVAL_CHUNK ||
      next.upserted.length >= MAX_PATCH_ITEMS ||
      size + w > WIRE_CHARS;
    if (full && next.upserted.length + next.removed.length + (next.moved?.length ?? 0) > 0) {
      out.push(next);
      next = { ...rest, upserted: [], removed: [] };
      size = 0;
    }
    if (last) next.upserted.push(last);
    next.removed.push(id);
    size += w;
  }
  out.push(next);
  return out;
}

/**
 * The ballots a receiver held in a vote's earlier rounds, by vote id (the
 * latest choice of each voter). A new round may bring back exactly these
 * (an undone "New round"), and only these: what this receiver saw itself.
 */
export type PriorBallots = ReadonlyMap<string, Readonly<Record<string, string>>>;

export interface ApplyPatchOptions {
  priorBallots?: PriorBallots;
}

/** A vote's round: unset is 0. */
export function voteRound(o: { round?: number }): number {
  return typeof o.round === "number" && Number.isFinite(o.round) ? o.round : 0;
}

/**
 * Apply an incoming patch against a current local list. Returns the merged
 * list. Objects with an older or equal version than the local copy are
 * discarded — LWW.
 *
 * Special-case for Voting objects: the `votes` map is keyed by voter id,
 * and each voter can only legitimately write their own slot. We
 * therefore:
 *   - Restrict incoming.votes writes to the key `patch.by` (so peer A
 *     cannot retroactively change peer B's vote — C13 in the audit).
 *   - Merge per-key with VALUE comparison (not just key count), so a
 *     same-user revote at equal version is not silently dropped (C11).
 *   - Freeze the vote set once `revealed` is true on either side — late
 *     votes can't leak in after reveal (C12).
 *   - Take a higher round whatever its version, and never a lower one
 *     (nextRound): those rules hold within one round.
 *
 * Any object's `stamps` merge person by person, whichever copy wins
 * (stamps.ts).
 *
 * Pure function, deterministic given the inputs.
 */
export function applyPatch(
  local: readonly WhiteboardObject[],
  sent: WhiteboardPatch,
  opts: ApplyPatchOptions = {}
): WhiteboardObject[] {
  const patch = sent.again ? withoutChangedSince(local, sent) : sent;
  const map = new Map(local.map((o) => [o.id, o]));
  // SECURITY: stamp the local copy of every accepted upsert with
  // `updatedBy = patch.by`. The peer can claim any string in their
  // payload (or omit the field — `updatedBy` is optional in the
  // validator), so the local record of "who last wrote this" must be
  // anchored to the carrier — not to the carrier's own claim, which
  // is unauthenticated until we have a server-side broker. Without
  // this stamping, a hostile peer can win an LWW race with
  // `{...payload, updatedBy: undefined}`, then send a follow-up
  // `removed` patch that the receiver accepts because
  // `existing.updatedBy === undefined` (the old fall-through). The
  // stamping closes that 2-step exploit and lets the removal check
  // below remain permissive enough for legitimate flows where
  // production code never sets `createdBy`.
  // Anchor BOTH `updatedBy` (the carrier) and `createdBy` (the creator) on the
  // local copy to `patch.by` — never the peer's own self-claim, matching the
  // trust model the removal check below relies on. Recording `createdBy` is
  // what lets the creator delete an object even after a DIFFERENT peer was the
  // last to edit it: without it the receiver's copy carries
  // `updatedBy = <last editor>` and `createdBy = undefined`, so the creator's
  // removal patch is silently dropped by the ownership check and the object
  // resurrects. We never let a later writer reassign an already-recorded
  // `createdBy` (preserve `existing.createdBy` first), so this does NOT reopen
  // the `updatedBy === undefined` removal exploit — the check still requires an
  // explicit creator/updater match.
  const stamp = (o: WhiteboardObject, existing?: WhiteboardObject): WhiteboardObject => ({
    ...o,
    updatedBy: patch.by,
    createdBy: existing?.createdBy ?? o.createdBy ?? patch.by,
  });
  const take = (incoming: WhiteboardObject, existing: WhiteboardObject | undefined) => {
    if (!existing) {
      // First sight of this id. For voting, we still restrict incoming
      // votes to the sender's own slot — preserves the invariant
      // "you can only vote for yourself" even on first-write.
      if (incoming.type === "voting") {
        map.set(incoming.id, stamp(restrictVotesToSender(incoming, patch.by)));
      } else {
        map.set(incoming.id, stamp(incoming));
      }
      return;
    }
    if (incoming.type === "voting" && existing.type === "voting") {
      // A round decides before the version: the new round's ballots go
      // in at any version (a facilitator's reset may carry a lower one
      // than ballots it hadn't seen yet), and an older round is never
      // taken back (an old client's frozen reveal, a late echo).
      const ahead = voteRound(incoming) - voteRound(existing);
      if (ahead < 0) return;
      if (ahead > 0) {
        const prior = opts.priorBallots?.get(incoming.id);
        map.set(incoming.id, stamp(nextRound(existing, incoming, patch.by, prior), existing));
        return;
      }
    }
    if (incoming.version > existing.version) {
      if (incoming.type === "voting" && existing.type === "voting") {
        const merged = mergeVoting(existing, incoming, patch.by);
        // A reveal kept over a later, unrevealed copy takes nothing of the
        // carrier's (mergeVoting only moves its version on): it stays this
        // copy's writer's, so the carrier isn't made its last writer.
        const kept = existing.revealed === true && incoming.revealed !== true;
        map.set(incoming.id, kept ? merged : stamp(merged, existing));
      } else {
        map.set(incoming.id, stamp(incoming, existing));
      }
    } else if (incoming.version === existing.version) {
      // Tie-break: same-version concurrent edits. Without a
      // deterministic order, peer A and peer B that both bumped a
      // shared object from v=5 to v=6 would each keep their own
      // value forever — heartbeats agree they're both at v=6 so
      // drift recovery never fires. Use `(updatedBy, updatedAt, id)`
      // as a tie-breaker; both peers compute the same winner because
      // the comparison is symmetric.
      if (incoming.type === "voting" && existing.type === "voting") {
        const merged = mergeVoting(existing, incoming, patch.by);
        if (!sameVoting(existing, merged)) map.set(incoming.id, stamp(merged, existing));
      } else if (sameVersionWinnerIsIncoming(existing, incoming)) {
        map.set(incoming.id, stamp(incoming, existing));
      }
      // Otherwise keep existing — both sides reach the same conclusion.
    }
  };
  for (const incoming of patch.upserted) {
    const existing = map.get(incoming.id);
    take(incoming, existing);
    // Stamps are each person's own, whoever's copy won (stamps.ts).
    const held = map.get(incoming.id);
    if (!existing || !held) continue;
    const stamps = mergeStamps(existing.stamps, incoming.stamps);
    if (held.stamps !== stamps) map.set(incoming.id, withStamps(held, stamps));
  }
  // patch.removed needs an ownership check. Without one, a hostile
  // peer can broadcast `{removed: ["every-id-they've-ever-seen"]}`
  // and wipe other users' work. We accept removals only if the
  // local object's `updatedBy` matches the patch sender (the user
  // is allowed to delete their own object) OR the local object's
  // `createdBy` matches the sender (creator can delete what they
  // made). For more restrictive auth, push the check to the
  // server-side broker.
  //
  // SECURITY: we deliberately do NOT accept a removal when
  // `existing.updatedBy === undefined`. An earlier version of this
  // code did, on the theory that "an object nobody has written to is
  // safe to delete". The hole: `updatedBy` is optional in the
  // validator, so a hostile peer can broadcast a 2-step exploit —
  // first an upsert with `updatedBy: undefined` (passes validation,
  // wins the LWW race if version > existing), then a removed patch
  // that the receiver accepts because `updatedBy` is now undefined
  // locally. Net effect: arbitrary object deletion. By requiring
  // explicit ownership we close this; objects that genuinely lack
  // `updatedBy` (legacy data, never edited) fall back to `createdBy`
  // which is set at creation.
  for (const id of patch.removed) {
    const existing = map.get(id);
    if (!existing) {
      // We don't have it locally — nothing to delete. Skip rather
      // than silently accept, so a heartbeat won't re-propagate the
      // stale tombstone.
      continue;
    }
    // Accept the removal if:
    //   - The sender is the last writer (they own it), OR
    //   - The object's `createdBy` matches the sender (creator can
    //     always delete their own creation).
    // NB: we do NOT accept on `existing.updatedBy === undefined` —
    // see the 2-step exploit description above.
    const canRemove = existing.updatedBy === patch.by || existing.createdBy === patch.by;
    if (canRemove) {
      map.delete(id);
    }
    // Otherwise we silently ignore — the hostile peer doesn't get
    // confirmation, but the local object survives.
  }
  return Array.from(map.values());
}

/**
 * `patch`'s removals, told again, without those of objects changed here
 * since they were deleted. The ownership check alone would let the
 * object's maker take away what a teammate wrote in it while away.
 */
function withoutChangedSince(
  local: readonly WhiteboardObject[],
  patch: WhiteboardPatch
): WhiteboardPatch {
  const here = new Map(local.map((o) => [o.id, o]));
  const changed = new Set<string>();
  for (const last of patch.upserted) {
    const o = here.get(last.id);
    if (o && !fromBefore(o, last)) changed.add(o.id);
  }
  if (changed.size === 0) return patch;
  return {
    ...patch,
    upserted: patch.upserted.filter((o) => !changed.has(o.id)),
    removed: patch.removed.filter((id) => !changed.has(id)),
  };
}

/**
 * The deletions `batch` tells of again that `local` still has the object
 * of, and that were made before `at`: a backup restored here then put
 * those objects back, with the version and time they had.
 */
export function deletedBefore(
  local: readonly WhiteboardObject[],
  batch: readonly WhiteboardPatch[],
  at: string
): WhiteboardObject[] {
  const last = batch.flatMap((p) => (p.again ? p.upserted : [])).filter((o) => o.updatedAt < at);
  if (last.length === 0) return last;
  const here = new Set(local.map((o) => o.id));
  return last.filter((o) => here.has(o.id));
}

/** What a batch of peers' patches does to a board. */
export interface InboundMerge {
  /** The board after every patch. */
  merged: WhiteboardObject[];
  /**
   * The objects new or changed: their version moved, or at the same
   * version a vote took a ballot, an object a stamp, or a teammate's edit
   * made at the same moment won.
   */
  upserted: WhiteboardObject[];
  /** The ids gone. */
  removed: string[];
  /** The ids a peer still had from before they were deleted, passed by (deleted-objects). */
  leftOver: string[];
}

/**
 * Fold a batch of peers' patches into `local` (one board's objects), and
 * say what changed. `priorBallots` is the receiver's memory of earlier
 * rounds' ballots (applyPatch): a vote whose round moves on leaves its
 * ballots there, merged over any it held before, as each patch lands. A
 * later patch in the same batch may need them: a "New round" and its
 * undo queued together (a tab in the background holds every frame's
 * patches) bring back what the first cleared. `deleted` is what this
 * client knows is gone: a copy left over from before is passed by, and
 * the removals the batch brings join it.
 */
export function mergeInbound(
  local: readonly WhiteboardObject[],
  batch: readonly WhiteboardPatch[],
  priorBallots?: Map<string, Record<string, string>>,
  deleted?: DeletedObjects
): InboundMerge {
  let merged: WhiteboardObject[] = local.slice();
  const leftOver: string[] = [];
  for (const sent of batch) {
    const patch = deleted ? withoutLeftOver(merged, sent, deleted, leftOver) : sent;
    const next = applyPatch(merged, patch, { priorBallots });
    if (priorBallots) rememberBallots(merged, next, patch, priorBallots);
    if (deleted) rememberRemovals(merged, next, patch, deleted);
    merged = next;
  }
  const localById = new Map(local.map((o) => [o.id, o]));
  const upserted: WhiteboardObject[] = [];
  const kept = new Set<string>();
  for (const o of merged) {
    kept.add(o.id);
    const was = localById.get(o.id);
    // applyPatch hands back the object it was given unless the patch changed
    // it: a later version, a vote's ballots or a stamp at the same one, or
    // the winner of two edits made at once, which have the same version too
    // (sameVersionWinnerIsIncoming). Left out here, that winner was never
    // saved, and each of the two kept its own.
    if (was !== o) upserted.push(o);
  }
  const removed = local.filter((o) => !kept.has(o.id)).map((o) => o.id);
  return { merged, upserted, removed, leftOver };
}

/**
 * `patch` without the copies left over from before their object was
 * deleted here, whose ids go in `leftOver`. A removal's own tombstone is
 * no such copy: it goes with it.
 */
function withoutLeftOver(
  board: readonly WhiteboardObject[],
  patch: WhiteboardPatch,
  deleted: DeletedObjects,
  leftOver: string[]
): WhiteboardPatch {
  const old = new Set(patch.upserted.filter((o) => deleted.isLeftOver(o)).map((o) => o.id));
  if (old.size === 0) return patch;
  for (const o of board) old.delete(o.id);
  for (const id of patch.removed) old.delete(id);
  if (old.size === 0) return patch;
  old.forEach((id) => leftOver.push(id));
  return { ...patch, upserted: patch.upserted.filter((o) => !old.has(o.id)) };
}

/** What `patch` removed (`before` → `after`), and what it says is gone that wasn't here. */
function rememberRemovals(
  before: readonly WhiteboardObject[],
  after: readonly WhiteboardObject[],
  patch: WhiteboardPatch,
  deleted: DeletedObjects
): void {
  if (patch.removed.length === 0) return;
  const gone = new Set(patch.removed);
  // Kept: a teammate's newer edit the deletion hadn't seen.
  for (const o of after) gone.delete(o.id);
  for (const o of before) if (gone.has(o.id)) deleted.note(tombstone(o, patch.at));
  for (const o of patch.upserted) if (gone.has(o.id)) deleted.note(o);
}

/** The ballots of each vote `patch` moved to a later round (`before` → `after`), kept in `prior`. */
function rememberBallots(
  before: readonly WhiteboardObject[],
  after: readonly WhiteboardObject[],
  patch: WhiteboardPatch,
  prior: Map<string, Record<string, string>>
): void {
  const ids = new Set(patch.upserted.filter((o) => o.type === "voting").map((o) => o.id));
  if (ids.size === 0) return;
  const was = new Map<string, WhiteboardVoting>();
  for (const o of before) if (o.type === "voting" && ids.has(o.id)) was.set(o.id, o);
  if (was.size === 0) return;
  for (const o of after) {
    const old = was.get(o.id);
    if (!old || o.type !== "voting" || voteRound(o) <= voteRound(old)) continue;
    if (old.votes && Object.keys(old.votes).length > 0) {
      prior.set(o.id, { ...prior.get(o.id), ...old.votes });
    }
  }
}

/** Deterministic tie-break for same-version concurrent edits on
 * non-voting objects. Both peers run this and reach the same
 * conclusion, so the LWW-with-equal-version state converges.
 *
 * Order: most-recent `updatedAt` wins; on timestamp tie,
 * lexicographic `updatedBy` wins; on user tie, `id` wins (this case
 * is effectively impossible). */
function sameVersionWinnerIsIncoming(
  existing: WhiteboardObject,
  incoming: WhiteboardObject
): boolean {
  const exAt = existing.updatedAt ?? existing.createdAt ?? "";
  const inAt = incoming.updatedAt ?? incoming.createdAt ?? "";
  if (exAt !== inAt) return inAt > exAt;
  const exBy = existing.updatedBy ?? existing.createdBy ?? "";
  const inBy = incoming.updatedBy ?? incoming.createdBy ?? "";
  if (exBy !== inBy) return inBy > exBy;
  return false; // identical metadata → keep existing
}

/** Build a new voting object that incorporates only the legitimate
 * incoming write — the sender's own slot — on top of the existing
 * vote map. Honours the "revealed" lockout. */
function mergeVoting(
  existing: WhiteboardObject & { type: "voting" },
  incoming: WhiteboardObject & { type: "voting" },
  sender: string
): WhiteboardObject & { type: "voting" } {
  // R11-fix: defensive default for `votes`. A pre-Phase-25 voting
  // object imported from an older export may have `votes: undefined`
  // (the runtime validator rejects this for fresh inbound peer
  // payloads, but locally-imported workspace state can bypass that
  // path). Without normalisation, the `... existing.votes` spread + `voter
  // in existing.votes` checks below throw `Cannot use 'in' on undefined`,
  // taking down the diff-sync loop for the entire affected user
  // session.
  if (!existing.votes || typeof existing.votes !== "object") {
    existing = { ...existing, votes: {} };
  }
  if (!incoming.votes || typeof incoming.votes !== "object") {
    incoming = { ...incoming, votes: {} };
  }
  // Higher-version writer wins for non-vote fields (question,
  // options, revealed, position). At the same version the winner is the
  // same on every peer, whichever copy arrives last
  // (sameVersionWinnerIsIncoming): taking the later arrival let a relayed
  // copy flip them back and forth, and two peers that edited from the
  // same copy each end with the other's.
  const incomingWins =
    incoming.version > existing.version ||
    (incoming.version === existing.version && sameVersionWinnerIsIncoming(existing, incoming));
  const baseFromWinner = incomingWins ? incoming : existing;
  // If EITHER side is revealed, freeze votes to the revealed snapshot.
  // Use the snapshot from whichever side flipped to revealed (it's the
  // authoritative tally).
  if (existing.revealed && !incoming.revealed) {
    // Existing already revealed — late incoming patch cannot un-reveal
    // or add votes. Over a later copy (a teammate voted again before the
    // reveal reached them) it moves one version past it, as nextRound
    // does: a peer holding that copy drops a lower version, so the
    // reveal at its own version would never reach it, and this peer
    // would keep merging the later copy back into its reveal.
    if (incoming.version > existing.version) {
      return { ...existing, version: Math.min(incoming.version + 1, MAX_VERSION) };
    }
    return { ...existing };
  }
  if (incoming.revealed && !existing.revealed) {
    // Incoming reveal wins the reveal-flip. SECURITY: we cannot trust
    // the carrier's vote map verbatim — a hostile peer could mint a
    // higher-versioned `revealed=true` patch carrying forged victim
    // votes ({alice:"FORGED", carol:"FORGED"}) and the receiver would
    // otherwise commit those tallies to its local store.
    //
    // R11-fix: snapshot the EXISTING votes verbatim at the moment of
    // reveal. Previously the merge accepted the sender's own slot
    // change during the reveal — allowing a malicious peer who saw
    // the pre-reveal tally trending against their preference to flip
    // revealed=true and simultaneously change their own vote (Planning
    // Poker integrity attack: "first to reveal wins re-write of
    // their own slot"). Now the act of revealing freezes the tally
    // exactly as it stood; vote changes MUST land in a pre-reveal
    // patch with strictly-lower version. Late writes from any peer
    // (including the revealer's last-second change) are dropped.
    return { ...incoming, votes: { ...existing.votes } };
  }
  if (existing.revealed && incoming.revealed) {
    // Both revealed — votes already frozen. Take the higher-version
    // copy's non-vote fields, KEEP THE UNION of declared votes.
    // Without unionising, a late `revealed=true` patch that
    // re-bumps the version (perhaps after a peer added a vote that
    // the revealer hadn't seen) would WIPE the missing votes here.
    // The comment used to claim this branch unions, but the code
    // only spread `baseFromWinner` — a real data-loss bug.
    return {
      ...baseFromWinner,
      votes: { ...existing.votes, ...incoming.votes },
    };
  }
  // Neither side revealed — accept incoming's vote ONLY for the
  // sender's own slot. This kills the "peer A spoofing peer B's
  // vote" attack.
  const nextVotes: Record<string, string> = { ...existing.votes };
  const senderVote = incoming.votes?.[sender];
  if (typeof senderVote === "string") {
    nextVotes[sender] = senderVote;
  } else if (sender in (incoming.votes ?? {}) === false && sender in existing.votes) {
    // Sender omitted their own slot in the new payload → they
    // retracted their vote.
    delete nextVotes[sender];
  }
  return { ...baseFromWinner, votes: nextVotes };
}

/**
 * A vote in a later round than this receiver's (`incoming`'s round is
 * higher): its question, options and reveal, with the ballots a sender
 * may put there. Its own (the sender's to cast), and any the receiver
 * already knows as they stand: in its copy (a round started that keeps
 * the ballots, as an undone Reveal does) or in an earlier round of its
 * own (`prior`: an undone "New round" brings back what everyone saw).
 * Anything else would be the sender's word for someone else's vote.
 *
 * Its version is the sender's, or, when this receiver's is as high
 * (ballots the sender hadn't seen when it started the round), one past
 * that: the next heartbeat then carries the round on to a peer still in
 * the old one, whose own version would otherwise keep it from asking.
 */
function nextRound(
  existing: WhiteboardVoting,
  incoming: WhiteboardVoting,
  sender: string,
  prior?: Readonly<Record<string, string>>
): WhiteboardVoting {
  const held: Readonly<Record<string, string>> =
    existing.votes && typeof existing.votes === "object" ? existing.votes : {};
  const sent: Readonly<Record<string, string>> =
    incoming.votes && typeof incoming.votes === "object" ? incoming.votes : {};
  const votes: Record<string, string> = {};
  for (const [voter, choice] of Object.entries(sent)) {
    if (typeof choice !== "string") continue;
    if (voter === sender || held[voter] === choice || prior?.[voter] === choice) {
      votes[voter] = choice;
    }
  }
  const version =
    incoming.version > existing.version
      ? incoming.version
      : Math.min(existing.version + 1, MAX_VERSION);
  return { ...incoming, votes, version };
}

/** Compare two voting objects: same `votes` map AND same revealed flag
 * AND same options. Used to skip no-op replacements that would otherwise
 * remount the voting widget. */
function sameVoting(
  a: WhiteboardObject & { type: "voting" },
  b: WhiteboardObject & { type: "voting" }
): boolean {
  if (a.revealed !== b.revealed) return false;
  if (voteRound(a) !== voteRound(b)) return false;
  // Non-vote fields that the user can edit. Without comparing these,
  // an at-same-version edit to `question` would be silently skipped.
  const aQuestion = (a as { question?: string }).question ?? "";
  const bQuestion = (b as { question?: string }).question ?? "";
  if (aQuestion !== bQuestion) return false;
  const aStoryId = (a as { storyId?: string }).storyId ?? "";
  const bStoryId = (b as { storyId?: string }).storyId ?? "";
  if (aStoryId !== bStoryId) return false;
  if (a.options.length !== b.options.length) return false;
  for (let i = 0; i < a.options.length; i++) {
    if (a.options[i] !== b.options[i]) return false;
  }
  const ak = Object.keys(a.votes);
  const bk = Object.keys(b.votes);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (a.votes[k] !== b.votes[k]) return false;
  }
  return true;
}

/** When an unknown voting object first lands, strip every vote that
 * isn't from the sender — defense against peer spoofing other users'
 * vote choices on initial sight.
 *
 * Even when `revealed: true`, we MUST NOT trust the carrier's vote
 * map verbatim — a hostile peer can mint a fresh `{type:"voting",
 * revealed:true, votes:{victim:"forged"}}` object and broadcast it
 * for the first time; the receiver would otherwise import the forged
 * tally because there's no prior local copy to compare against. The
 * reveal-sticky guarantee only holds when we ALREADY have a local
 * copy of the (pre-reveal) votes — on first sight we have nothing to
 * anchor the tally to, so we treat the same way as an un-revealed
 * object: only the sender's own slot is trusted. Other peers who hold
 * the legitimate pre-reveal votes will heartbeat their copy in and
 * mergeVoting's union branch reconstructs the correct tally. */
function restrictVotesToSender(
  o: WhiteboardObject & { type: "voting" },
  sender: string
): WhiteboardObject {
  const keys = Object.keys(o.votes);
  if (keys.length === 0) return o;
  if (keys.length === 1 && keys[0] === sender) return o;
  const senderVote = o.votes[sender];
  const next: Record<string, string> = {};
  if (typeof senderVote === "string") next[sender] = senderVote;
  return { ...o, votes: next };
}

/**
 * Compare local versions against a peer's heartbeat. Returns object IDs
 * the peer claims to have at higher (or unknown-to-us) versions — the
 * receiver should then request those via `whiteboard:request`.
 */
export function detectDrift(local: readonly WhiteboardObject[], hb: WhiteboardHeartbeat): string[] {
  const localVer = new Map(local.map((o) => [o.id, o.version]));
  const needed: string[] = [];
  for (const [id, ver] of Object.entries(hb.versions)) {
    const lv = localVer.get(id);
    if (lv === undefined || lv < ver) needed.push(id);
  }
  return needed;
}

const HEARTBEAT_MAX_KEYS = 500;

/**
 * Build a heartbeat from the current local objects.
 *
 * Caps the keyset to {@link HEARTBEAT_MAX_KEYS} (preferring objects with
 * higher versions, i.e. recently edited ones) so that boards with
 * thousands of stickies don't blow Supabase Realtime's message-size cap
 * with a 10-second-cadence broadcast. Drift recovery on boards larger
 * than the cap will need additional patches — acceptable since older
 * un-touched objects rarely drift.
 */
export function buildHeartbeat(
  local: readonly WhiteboardObject[],
  by: string
): WhiteboardHeartbeat {
  const versions: Record<string, number> = {};
  const sample =
    local.length <= HEARTBEAT_MAX_KEYS
      ? local
      : [...local].sort((a, b) => b.version - a.version).slice(0, HEARTBEAT_MAX_KEYS);
  for (const o of sample) versions[o.id] = o.version;
  return { versions, by, at: new Date().toISOString() };
}

/** Bump version on a single object — used by every editor before upserting. */
export function bumpVersion<T extends WhiteboardObject>(o: T, userId?: string): T {
  return {
    ...o,
    version: o.version + 1,
    updatedAt: new Date().toISOString(),
    updatedBy: userId ?? o.updatedBy,
  };
}
