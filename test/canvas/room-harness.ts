/**
 * An in-memory live room for the canvas's sync tests (Canvas round 2,
 * PR 11). NOT a test file: imported by them.
 *
 * - FakeChannel: the room's wire. Every event sent goes to every other
 *   client on it (Supabase's broadcast, which doesn't echo to its
 *   sender), queued until `deliver()`, so a test decides when.
 * - fakeRoom(channel, id): what useRoom returns, for a real
 *   useCanvasRoom (mock "@/lib/realtime/use-room" with it).
 * - Peer: a client in memory, on the new rules (diff-sync's mergeInbound
 *   and outgoingPatches) or an OLD one (master's applyPatch, which knows
 *   no rounds, and a removal sent bare, without tombstones), with its own
 *   copy of the board.
 */
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  buildHeartbeat,
  createDiffer,
  detectDrift,
  mergeInbound,
  outgoingPatches,
  type Differ,
  type WhiteboardHeartbeat,
  type WhiteboardPatch,
  type WhiteboardRequest,
} from "@/lib/whiteboard/diff-sync";
import { oldApplyPatch } from "./old-diff-sync";

type Handler = (payload: unknown) => void;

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
    const copy = JSON.parse(JSON.stringify(payload)) as unknown;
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
      this.objects = mergeInbound(this.objects, [patch], this.prior).merged;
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
