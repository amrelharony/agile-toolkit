/**
 * An in-memory live room for the canvas's sync tests (Canvas round 2,
 * PR 11). NOT a test file: imported by them.
 *
 * - FakeChannel: the room's wire. Every event sent goes to every other
 *   client on it (Supabase's broadcast, which doesn't echo to its
 *   sender), queued until `deliver()`, so a test decides when. A message
 *   over ROOM_LIMIT is dropped without a word, as Supabase does.
 * - fakeRoom(channel, id): what useRoom returns, for a real
 *   useCanvasRoom (mock "@/lib/realtime/use-room" with it).
 * - Peer: a client in memory, on the new rules (diff-sync's mergeInbound
 *   and outgoingPatches) or an OLD one (master's applyPatch, which knows
 *   no rounds, and a removal sent bare, without tombstones), with its own
 *   copy of the board. A new one remembers what was deleted, as the room
 *   does (deleted-objects).
 * - SessionPeer (PR 13): a new client that also knows the board session
 *   (lib/whiteboard/session): it takes records as the room does, answers
 *   a join (`all`) or a session request after its own delay unless
 *   another peer answers first, and can join itself. The old Peer knows
 *   none of it: no `whiteboard:session`, and a join's empty `ids`.
 */
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  buildHeartbeat,
  createDiffer,
  detectDrift,
  mergeInbound,
  outgoingPatches,
  removalPatches,
  type Differ,
  type WhiteboardHeartbeat,
  type WhiteboardPatch,
  type WhiteboardRequest,
} from "@/lib/whiteboard/diff-sync";
import { createDeletedObjects, tombstone } from "@/lib/whiteboard/deleted-objects";
import { withPictures } from "@/lib/whiteboard/picture-wire";
import {
  JOIN_CHUNK,
  answerDelayMs,
  authoriseReceived,
  chunked,
  compareSessions,
  isFacilitator,
  readSessionMessage,
  type SessionMessage,
  type WhiteboardSession,
} from "@/lib/whiteboard/session";
import { oldApplyPatch } from "./old-diff-sync";

type Handler = (payload: unknown) => void;

/** The most bytes one message on Supabase's free plan carries. */
export const ROOM_LIMIT = 256 * 1024;

interface Sent {
  from: string;
  event: string;
  payload: unknown;
}

export class FakeChannel {
  private readonly subs: { owner: string; event: string; fn: Handler }[] = [];
  private queue: Sent[] = [];
  /** Every patch sent, in order, for a test to look at. */
  readonly patches: { from: string; patch: WhiteboardPatch }[] = [];
  /** Clients whose network is down: nothing they send goes, and nothing reaches them. */
  readonly away = new Set<string>();

  subscribe(owner: string, event: string, fn: Handler): () => void {
    const sub = { owner, event, fn };
    this.subs.push(sub);
    return () => {
      const i = this.subs.indexOf(sub);
      if (i >= 0) this.subs.splice(i, 1);
    };
  }

  send(from: string, event: string, payload: unknown): void {
    // As the wire would: what arrives is a copy, never the sender's objects.
    if (this.away.has(from)) return;
    const text = JSON.stringify(payload);
    if (new TextEncoder().encode(text).length > ROOM_LIMIT) return;
    const copy = JSON.parse(text) as unknown;
    if (event === "whiteboard:patch") {
      this.patches.push({ from, patch: copy as WhiteboardPatch });
    }
    this.queue.push({ from, event, payload: copy });
  }

  /** Hand everything sent so far to its receivers, and what they send back, until quiet. */
  deliver(maxRounds = 20): void {
    for (let round = 0; round < maxRounds && this.queue.length > 0; round++) {
      const batch = this.queue;
      this.queue = [];
      for (const m of batch) {
        for (const s of this.subs.slice()) {
          if (this.away.has(s.owner)) continue;
          if (s.owner !== m.from && s.event === m.event) s.fn(m.payload);
        }
      }
    }
  }

  get pending(): number {
    return this.queue.length;
  }
}

/** useRoom's handle on `channel` for the client `userId` (a real useCanvasRoom's). */
export function fakeRoom(channel: FakeChannel, userId: string) {
  return {
    isConnected: true,
    isLocalOnly: false,
    userId,
    members: [] as { id: string }[],
    broadcast: (event: string, payload: unknown) => channel.send(userId, event, payload),
    subscribeToEvent: (event: string, fn: Handler) => channel.subscribe(userId, event, fn),
  };
}

export class Peer {
  objects: WhiteboardObject[];
  private readonly differ: Differ;
  private readonly prior = new Map<string, Record<string, string>>();
  private readonly deleted = createDeletedObjects();

  constructor(
    readonly id: string,
    private readonly channel: FakeChannel,
    readonly rules: "new" | "old" = "new",
    initial: readonly WhiteboardObject[] = []
  ) {
    this.objects = initial.slice();
    this.differ = createDiffer(initial);
    channel.subscribe(id, "whiteboard:patch", (raw) => this.receive(raw as WhiteboardPatch));
    channel.subscribe(id, "whiteboard:heartbeat", (raw) =>
      this.onHeartbeat(raw as WhiteboardHeartbeat)
    );
    channel.subscribe(id, "whiteboard:request", (raw) => this.answer(raw as WhiteboardRequest));
  }

  find(id: string): WhiteboardObject | undefined {
    return this.objects.find((o) => o.id === id);
  }

  /** A change made on this client, sent as its build sends it. */
  edit(change: (objects: WhiteboardObject[]) => WhiteboardObject[]): void {
    this.objects = change(this.objects.slice());
    const result = this.differ.diff(this.objects, this.id);
    if (result.empty) return;
    for (const o of result.removedCopies) this.deleted.note(tombstone(o, result.value.at));
    const patches =
      this.rules === "new" ? outgoingPatches(result.value, result.removedCopies) : [result.value];
    for (const p of patches) this.channel.send(this.id, "whiteboard:patch", p);
  }

  /** One object changed here, one version on. */
  update(id: string, patch: Partial<WhiteboardObject>): void {
    this.edit((list) =>
      list.map((o) =>
        o.id === id
          ? ({
              ...o,
              ...patch,
              version: o.version + 1,
              updatedAt: new Date().toISOString(),
            } as WhiteboardObject)
          : o
      )
    );
  }

  remove(id: string): void {
    this.edit((list) => list.filter((o) => o.id !== id));
  }

  heartbeat(): void {
    this.channel.send(this.id, "whiteboard:heartbeat", buildHeartbeat(this.objects, this.id));
  }

  private receive(patch: WhiteboardPatch): void {
    if (patch.by === this.id) return;
    if (this.rules === "new") {
      const pictureOf = (id: string) => {
        const o = this.find(id);
        return o?.type === "image" ? o.src : undefined;
      };
      const upserted = patch.upserted.concat(withPictures(patch.moved ?? [], pictureOf));
      const merge = mergeInbound(this.objects, [{ ...patch, upserted }], this.prior, this.deleted);
      this.objects = merge.merged;
      for (const p of removalPatches(this.deleted.tombstones(merge.leftOver), this.id)) {
        this.channel.send(this.id, "whiteboard:patch", p);
      }
    } else {
      this.objects = oldApplyPatch(this.objects, patch);
    }
    this.differ.reset(this.objects);
  }

  private onHeartbeat(hb: WhiteboardHeartbeat): void {
    if (hb.by === this.id) return;
    const ids = detectDrift(this.objects, hb);
    if (ids.length > 0) this.channel.send(this.id, "whiteboard:request", { ids, by: this.id });
  }

  private answer(req: WhiteboardRequest): void {
    if (req.by === this.id) return;
    const want = new Set(req.ids);
    const have = this.objects.filter((o) => want.has(o.id));
    if (have.length === 0) return;
    const patch: WhiteboardPatch = {
      upserted: have,
      removed: [],
      by: this.id,
      at: new Date().toISOString(),
    };
    this.channel.send(this.id, "whiteboard:patch", patch);
  }
}

/**
 * A new client that knows the board session (see the file's note). Its
 * record is `session`; `anchor` the owner it knows of (an invite's).
 */
export class SessionPeer extends Peer {
  session: WhiteboardSession | null;
  /** Every session message it was sent, as it arrived. */
  readonly received: SessionMessage[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    id: string,
    private readonly wire: FakeChannel,
    private readonly opts: {
      boardId: string;
      initial?: readonly WhiteboardObject[];
      session?: WhiteboardSession | null;
      anchor?: string | null;
    }
  ) {
    super(id, wire, "new", opts.initial ?? []);
    this.session = opts.session ?? null;
    wire.subscribe(id, "whiteboard:session", (raw) => this.onSession(raw));
    wire.subscribe(id, "whiteboard:request", (raw) => this.onRequest(raw as WhiteboardRequest));
    wire.subscribe(id, "whiteboard:patch", (raw) => {
      const p = raw as WhiteboardPatch;
      if (p.for !== undefined) this.hold(p.for, "objects");
    });
  }

  /** Asks the room for the whole board and its record. */
  join(): void {
    this.wire.send(this.id, "whiteboard:request", { ids: [], by: this.id, all: true });
  }

  /** Sends its record (a heartbeat's, or a change it made). */
  sendSession(session: WhiteboardSession | null = this.session): void {
    if (session) this.session = session;
    this.wire.send(this.id, "whiteboard:session", { session, by: this.id });
  }

  /** Drops its answers still waiting. */
  stop(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
  }

  private onSession(raw: unknown): void {
    const msg = readSessionMessage(raw, this.opts.boardId);
    if (!msg) return;
    this.received.push(msg);
    if (msg.for !== undefined) this.hold(msg.for, "session");
    const prev = this.session;
    if (prev && compareSessions(msg.session, prev) <= 0) return;
    if (!authoriseReceived(msg.session, prev, msg.by, this.opts.anchor ?? null)) return;
    this.session = msg.session;
  }

  private onRequest(req: WhiteboardRequest): void {
    if (req.by === this.id) return;
    if (req.all === true || req.session === true) this.schedule(req.by, "session");
    if (req.all === true) this.schedule(req.by, "objects");
  }

  private hold(requester: string, part: "session" | "objects"): void {
    const key = `${part}:${requester}`;
    const t = this.timers.get(key);
    if (t === undefined) return;
    clearTimeout(t);
    this.timers.delete(key);
  }

  private schedule(requester: string, part: "session" | "objects"): void {
    const key = `${part}:${requester}`;
    if (this.timers.has(key)) return;
    const facilitator = isFacilitator(this.session, this.id, this.opts.anchor ?? null);
    this.timers.set(
      key,
      setTimeout(
        () => {
          this.timers.delete(key);
          if (part === "session") {
            if (this.session) {
              this.wire.send(this.id, "whiteboard:session", {
                session: this.session,
                by: this.id,
                for: requester,
              });
            }
            return;
          }
          const runs = this.objects.length === 0 ? [[]] : chunked(this.objects, JOIN_CHUNK);
          for (const upserted of runs) {
            const patch: WhiteboardPatch = {
              upserted,
              removed: [],
              by: this.id,
              at: new Date().toISOString(),
              for: requester,
            };
            this.wire.send(this.id, "whiteboard:patch", patch);
          }
        },
        answerDelayMs(this.id, requester, facilitator)
      )
    );
  }
}
