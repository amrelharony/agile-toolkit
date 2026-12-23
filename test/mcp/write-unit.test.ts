/**
 * The MCP write unit (audit V3 FLOW-01): each tools/call's entity writes are
 * kept until its handler returns, then saved as compare-and-sets on the rows
 * it read; a row someone else changed meanwhile re-runs the handler.
 *
 * Small test actions call the real server-store functions, run by the real
 * runner (runInWriteUnit, as the MCP transport runs each tools/call), over a
 * stateful fake of the Supabase sync tables (fake-sync-tables.ts). "Someone
 * else" is fakeDb.write, which changes a row directly as another device or
 * call would. flow01-concurrent-writes.test.ts drives real tools through the
 * transport itself.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@supabase/supabase-js", async () => {
  const { fakeDb } = await import("./fake-sync-tables");
  return { createClient: () => fakeDb.client() };
});

import { fakeDb, type Statement } from "./fake-sync-tables";
import { WRITE_UNIT_ATTEMPTS, runInWriteUnit } from "@/lib/mcp/write-unit-runner";
import { registry } from "@/lib/actions/registry";
import { makeContext, type ActionContext } from "@/lib/actions/context";
import {
  WORKSPACE_SCALARS_STORE_KEY,
  serverBulkUpsertEntities,
  serverDeleteEntity,
  serverGetEntity,
  serverListEntities,
  serverPatchWorkspaceBlob,
  serverUpsertEntity,
  serverVersionedUpdate,
} from "@/lib/actions/server-store";

const U = "u1";
const KIND = "workspace:wuDoc";
type Doc = { id: string; items: string[]; version?: number };

/** Seed (or overwrite, as another writer) a doc row. */
const put = (id: string, items: string[], extra: Record<string, unknown> = {}) =>
  fakeDb.write("user_entities", {
    user_id: U,
    kind: KIND,
    entity_id: id,
    payload: { id, items },
    ...extra,
  });
const items = (id: string) => (fakeDb.entity(U, KIND, id)?.payload as Doc | undefined)?.items;
/** Another writer appends to a doc. */
const theirs = (id: string, item: string) => put(id, [...(items(id) ?? []), item]);

/** An action's mcpHandler run as one write unit, its result or error as the transport reports them. */
async function call(name: string, args: Record<string, unknown> = {}) {
  const action = registry.resolve(name)!;
  try {
    const body = await runInWriteUnit(() =>
      action.mcpHandler!(structuredClone(args), makeContext(U, "mcp"))
    );
    return { isError: false, body: JSON.parse(JSON.stringify(body)) };
  } catch (err) {
    return { isError: true, body: { error: (err as Error).message } };
  }
}

/** Whether a write statement aims at this entity id. */
const writesTo = (s: Statement, id: string) =>
  s.verb !== "select" &&
  s.table === "user_entities" &&
  (s.filters.some((f) => f.col === "entity_id" && f.value === id) ||
    (s.rows ?? []).some((r) => r.entity_id === id));

let runs = 0;
/** Runs of `__wu.both` by the item it adds. */
let runsBy: Record<string, number> = {};
/** Runs inside the handler after its reads: the place "someone else" writes. */
let meanwhile: (run: number) => void = () => {};

/** Writes a handler started and didn't wait for: how each ended ("saved", or its error). */
let stragglers: Promise<string[]> = Promise.resolve([]);
/** What the stragglers wait for before they write. */
let stragglersGo: Promise<void> = Promise.resolve();
const settle = (p: Promise<unknown>) =>
  p.then(
    () => "saved",
    (e: unknown) => (e as Error).message
  );
/** Every kind of server-store write, each settled. */
const everyWrite = (userId: string) =>
  Promise.all([
    settle(serverUpsertEntity<Doc>(userId, KIND, { id: "late", items: ["late"] })),
    settle(serverDeleteEntity(userId, KIND, "d0")),
    settle(serverBulkUpsertEntities<Doc>(userId, KIND, [{ id: "late2", items: [] }])),
    settle(serverVersionedUpdate<Doc>(userId, KIND, "d0", (d) => ({ ...d, items: ["late"] }))),
    settle(serverPatchWorkspaceBlob(userId, { teamName: "Late" })),
  ]);

/**
 * Hold every entity update until none has come for a few ms, then let them
 * through crosswise: call A's rows first to last, call B's last to first,
 * taking turns (others, such as undos, first). Two calls that send their
 * rows together then each win one row and lose the other.
 */
function crosswise(): void {
  let held: Array<{ s: Statement; go: () => void }> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const by = (s: Statement) => (s.values?.payload as Doc | undefined)?.items.slice(-1)[0];
  const idOf = (s: Statement) => String(s.filters.find((f) => f.col === "entity_id")?.value);
  const release = () => {
    const ofCall = (who: string, dir: number) =>
      held.filter((h) => by(h.s) === who).sort((x, y) => dir * (idOf(x.s) < idOf(y.s) ? -1 : 1));
    const a = ofCall("A", 1);
    const b = ofCall("B", -1);
    const order = held.filter((h) => by(h.s) !== "A" && by(h.s) !== "B");
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i]) order.push(a[i]);
      if (b[i]) order.push(b[i]);
    }
    held = [];
    for (const h of order) h.go();
  };
  fakeDb.beforeStatement = (s) => {
    if (s.verb !== "update" || s.table !== "user_entities") return;
    return new Promise<void>((go) => {
      held.push({ s, go });
      if (timer) clearTimeout(timer);
      timer = setTimeout(release, 5);
    });
  };
}

type Handler = (p: Record<string, unknown>, ctx: ActionContext) => Promise<unknown>;
const ACTIONS: Record<string, Handler> = {
  // Read a doc, append an item, write it back: the read-modify-write every tool does.
  append: async (p, ctx) => {
    runs += 1;
    const id = p.id as string;
    const doc = (await serverGetEntity<Doc>(ctx.userId, KIND, id)) ?? { id, items: [] };
    meanwhile(runs);
    const next = { ...doc, items: [...doc.items, p.item as string] };
    await serverUpsertEntity<Doc>(ctx.userId, KIND, next);
    return { items: next.items };
  },
  // Append to two docs.
  pair: async (_p, ctx) => {
    runs += 1;
    const [a, b] = await Promise.all([
      serverGetEntity<Doc>(ctx.userId, KIND, "a1"),
      serverGetEntity<Doc>(ctx.userId, KIND, "b1"),
    ]);
    meanwhile(runs);
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...a!, items: [...a!.items, "mine"] });
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...b!, items: [...b!.items, "mine"] });
    return { ok: true };
  },
  // Add this call's item to d1 and d2.
  both: async (p, ctx) => {
    const item = p.item as string;
    runsBy[item] = (runsBy[item] ?? 0) + 1;
    const d1 = await serverGetEntity<Doc>(ctx.userId, KIND, "d1");
    const d2 = await serverGetEntity<Doc>(ctx.userId, KIND, "d2");
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...d2!, items: [...d2!.items, item] });
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...d1!, items: [...d1!.items, item] });
    return { ok: true };
  },
  // Writes d1, and starts writes it doesn't wait for: they go once stragglersGo settles.
  straggle: async (_p, ctx) => {
    runs += 1;
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { id: "d1", items: ["mine"] });
    stragglers = stragglersGo.then(() => everyWrite(ctx.userId));
    return { ok: true };
  },
  // Writes, then reads them back within the same call.
  read_own: async (_p, ctx) => {
    runs += 1;
    const d2: Doc = { id: "d2", items: ["new"] };
    await serverUpsertEntity<Doc>(ctx.userId, KIND, d2);
    d2.items.push("changed after the write"); // never written: the write took a copy
    await serverDeleteEntity(ctx.userId, KIND, "d1");
    await serverBulkUpsertEntities<Doc>(ctx.userId, KIND, [
      { id: "d4", items: ["four"] },
      { id: "d3", items: ["three"] },
    ]);
    return {
      d2: await serverGetEntity<Doc>(ctx.userId, KIND, "d2"),
      d1: await serverGetEntity<Doc>(ctx.userId, KIND, "d1"),
      listIds: (await serverListEntities<Doc>(ctx.userId, KIND)).map((d) => d.id),
      inDatabaseYet: {
        d2: fakeDb.entity(U, KIND, "d2") !== undefined,
        d1Deleted: fakeDb.entity(U, KIND, "d1")?.deleted === true,
      },
    };
  },
  // Writes, then fails.
  write_then_fail: async (_p, ctx) => {
    runs += 1;
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { id: "d5", items: ["x"] });
    throw new Error("Stopped on purpose.");
  },
  // A row, then a versioned update, then a blob patch: the order of the writes.
  row_then_immediate: async (_p, ctx) => {
    runs += 1;
    const d1 = await serverGetEntity<Doc>(ctx.userId, KIND, "d1");
    meanwhile(runs);
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...d1!, items: [...d1!.items, "mine"] });
    await serverVersionedUpdate<Doc>(ctx.userId, KIND, "d0", (d) => ({
      ...d,
      items: [...d.items, "versioned"],
    }));
    await serverPatchWorkspaceBlob(ctx.userId, { teamName: `Team ${runs}` });
    return { ok: true };
  },
  // A row and a blob patch (both saved), then a row that changed meanwhile.
  blob_then_row: async (_p, ctx) => {
    runs += 1;
    const d1 = await serverGetEntity<Doc>(ctx.userId, KIND, "d1");
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...d1!, items: [...d1!.items, "mine"] });
    await serverPatchWorkspaceBlob(ctx.userId, { teamName: "Blob" });
    const d2 = await serverGetEntity<Doc>(ctx.userId, KIND, "d2");
    meanwhile(runs);
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...d2!, items: [...d2!.items, "mine"] });
    return { ok: true };
  },
  // A row, then a blob patch whose save of that row fails and is caught, then another row.
  catch_flush: async (_p, ctx) => {
    runs += 1;
    const d1 = await serverGetEntity<Doc>(ctx.userId, KIND, "d1");
    meanwhile(runs);
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...d1!, items: [...d1!.items, "mine"] });
    let caught = "";
    try {
      await serverPatchWorkspaceBlob(ctx.userId, { teamName: `Team ${runs}` });
    } catch (e) {
      caught = (e as Error).message;
    }
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { id: "d3", items: [`run ${runs}`] });
    return { caught };
  },
  // Reads d1 twice at once (a list and a get), and writes it from the list's copy.
  list_and_get: async (_p, ctx) => {
    runs += 1;
    const [all] = await Promise.all([
      serverListEntities<Doc>(ctx.userId, KIND),
      serverGetEntity<Doc>(ctx.userId, KIND, "d1"),
    ]);
    const d1 = all.find((d) => d.id === "d1")!;
    await serverUpsertEntity<Doc>(ctx.userId, KIND, { ...d1, items: [...d1.items, "mine"] });
    return { ok: true };
  },
  // Two new docs, with ids of this run.
  create_two: async (_p, ctx) => {
    runs += 1;
    await serverBulkUpsertEntities<Doc>(ctx.userId, KIND, [
      { id: `n${runs}a`, items: ["mine"] },
      { id: `n${runs}b`, items: ["mine"] },
    ]);
    return { ok: true };
  },
};

beforeAll(() => {
  for (const [name, mcpHandler] of Object.entries(ACTIONS)) {
    registry.register({
      id: `__wu.${name}`,
      toolId: "__wu",
      name,
      category: "write",
      description: `Write-unit test action ${name}.`,
      paramsSchema: z.object({ id: z.string().optional(), item: z.string().optional() }),
      handler: async () => ({ browser: true }),
      mcpHandler,
    });
  }
});
afterAll(() => {
  for (const name of Object.keys(ACTIONS)) registry.unregister(`__wu.${name}`);
});

beforeEach(() => {
  fakeDb.reset();
  runs = 0;
  runsBy = {};
  meanwhile = () => {};
  stragglers = Promise.resolve([]);
  stragglersGo = Promise.resolve();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
});

describe("a row changed between the read and the save", () => {
  it("runs the handler again on the new row, and both changes stay", async () => {
    put("d1", ["seed"]);
    meanwhile = (run) => {
      if (run === 1) theirs("d1", "theirs");
    };
    const res = await call("__wu.append", { id: "d1", item: "mine" });
    expect(res).toEqual({ isError: false, body: { items: ["seed", "theirs", "mine"] } });
    expect(runs).toBe(2);
    expect(items("d1")).toEqual(["seed", "theirs", "mine"]);
  });

  it(`gives up after ${WRITE_UNIT_ATTEMPTS} runs, saves nothing and says to call again`, async () => {
    put("d1", ["seed"]);
    meanwhile = (run) => theirs("d1", `theirs ${run}`);
    const res = await call("__wu.append", { id: "d1", item: "mine" });
    expect(WRITE_UNIT_ATTEMPTS).toBe(4);
    expect(runs).toBe(4);
    expect(res).toEqual({
      isError: true,
      body: {
        error:
          "Nothing was saved: workspace:wuDoc/d1 changed while this call was running, 4 times. Call it again.",
      },
    });
    expect(items("d1")).toEqual(["seed", "theirs 1", "theirs 2", "theirs 3", "theirs 4"]);
  });

  it("a conflict on the second of two rows puts the first back, then runs again", async () => {
    put("a1", ["seed"]);
    put("b1", ["seed"]);
    let once = false;
    fakeDb.beforeStatement = (s) => {
      if (once || !writesTo(s, "b1")) return;
      once = true;
      theirs("b1", "theirs");
    };
    const res = await call("__wu.pair");
    expect(res).toEqual({ isError: false, body: { ok: true } });
    expect(runs).toBe(2);
    expect(items("a1")).toEqual(["seed", "mine"]);
    expect(items("b1")).toEqual(["seed", "theirs", "mine"]);
    // The first run's a1 was written and then put back to what it was.
    const a1Writes = fakeDb.statements.filter((s) => writesTo(s, "a1"));
    expect(a1Writes.map((s) => (s.values?.payload as Doc).items)).toEqual([
      ["seed", "mine"],
      ["seed"],
      ["seed", "mine"],
    ]);
  });

  it("when the first row can't be put back (someone wrote over it), names what was saved", async () => {
    put("a1", ["seed"]);
    put("b1", ["seed"]);
    let once = false;
    fakeDb.beforeStatement = (s) => {
      if (once || !writesTo(s, "b1")) return;
      once = true;
      theirs("b1", "theirs b");
      theirs("a1", "theirs a"); // on top of this call's a1
    };
    const res = await call("__wu.pair");
    expect(runs).toBe(1);
    expect(res).toEqual({
      isError: true,
      body: {
        error:
          "Only part of this call was saved: workspace:wuDoc/a1 was saved; workspace:wuDoc/b1 was not, because workspace:wuDoc/b1 changed while this call was running. Read them before calling it again.",
      },
    });
    expect(items("a1")).toEqual(["seed", "mine", "theirs a"]);
    expect(items("b1")).toEqual(["seed", "theirs b"]);
  });
});

describe("ids an .in() list can't carry", () => {
  it.each(['note "a, b"', "C:\\temp (1)", '"quoted"'])(
    "a row with id %s is saved like any other",
    async (id) => {
      put(id, ["seed"]);
      const res = await call("__wu.append", { id, item: "mine" });
      expect(res).toEqual({ isError: false, body: { items: ["seed", "mine"] } });
      expect(runs).toBe(1);
      expect(items(id)).toEqual(["seed", "mine"]);
    }
  );

  it("other ids are still read together, in one list", async () => {
    put("d1", ["seed"]);
    put("d2", ["seed"]);
    expect(await call("__wu.both", { item: "A" })).toEqual({ isError: false, body: { ok: true } });
    const inLists = fakeDb.statements.filter((s) => s.filters.some((f) => f.op === "in"));
    expect(inLists.map((s) => s.filters.find((f) => f.op === "in")!.value)).toEqual([["d1", "d2"]]);
  });
});

describe("two reads of one row in a call", () => {
  it("that saw it at different versions make a write to it run again, whichever answer came first", async () => {
    put("d1", ["seed"]);
    // Run 1: the list reads d1, then someone changes d1, then the get reads
    // the new d1 and answers; the list's answer (the older d1) comes last.
    let listRan!: () => void;
    const listHasRun = new Promise<void>((resolve) => (listRan = resolve));
    let listed = false;
    fakeDb.afterStatement = (s) => {
      if (listed || s.verb !== "select" || !s.order) return;
      listed = true;
      listRan();
      return new Promise((go) => setTimeout(go, 20));
    };
    let got = false;
    fakeDb.beforeStatement = async (s) => {
      const getsD1 =
        s.verb === "select" && s.filters.some((f) => f.col === "entity_id" && f.value === "d1");
      if (got || !getsD1) return;
      got = true;
      await listHasRun;
      theirs("d1", "theirs");
    };
    const res = await call("__wu.list_and_get");
    expect(res).toEqual({ isError: false, body: { ok: true } });
    // Run 1 wrote from the list's older copy, so it was not saved.
    expect(items("d1")).toEqual(["seed", "theirs", "mine"]);
    expect(runs).toBe(2);
  });
});

describe("two calls writing the same rows at once", () => {
  it("meet at the first row: one saves, the other runs again, and neither gives up", async () => {
    put("d1", ["seed"]);
    put("d2", ["seed"]);
    crosswise();
    const [a, b] = await Promise.all([
      call("__wu.both", { item: "A" }),
      call("__wu.both", { item: "B" }),
    ]);
    expect([a, b]).toEqual([
      { isError: false, body: { ok: true } },
      { isError: false, body: { ok: true } },
    ]);
    // A's d1 went first, so A never lost a row; B lost at d1 and ran again.
    expect(runsBy.A).toBe(1);
    expect(runsBy.B).toBeGreaterThan(1);
    expect(items("d1")).toEqual(["seed", "A", "B"]);
    expect(items("d2")).toEqual(["seed", "A", "B"]);
  });
});

describe("inside one call", () => {
  it("reads see the call's own writes, and nothing reaches the database before it returns", async () => {
    put("d0", []);
    put("d1", ["seed"]);
    const res = await call("__wu.read_own");
    expect(res.isError).toBe(false);
    expect(res.body).toEqual({
      d2: { id: "d2", items: ["new"] },
      d1: null,
      listIds: ["d0", "d2", "d3", "d4"],
      inDatabaseYet: { d2: false, d1Deleted: false },
    });
    expect(items("d2")).toEqual(["new"]);
    expect(fakeDb.entity(U, KIND, "d1")).toMatchObject({ deleted: true });
    expect(items("d3")).toEqual(["three"]);
    expect(items("d4")).toEqual(["four"]);
  });

  it("a handler that fails saves none of its writes", async () => {
    const res = await call("__wu.write_then_fail");
    expect(res).toEqual({ isError: true, body: { error: "Stopped on purpose." } });
    expect(runs).toBe(1);
    expect(fakeDb.entity(U, KIND, "d5")).toBeUndefined();
  });
});

describe("a write the handler didn't wait for", () => {
  const late = (what: string) =>
    `A write to ${what} came after its MCP call's handler had returned, so it was not saved: an mcpHandler must await every write before it returns.`;
  const LATE = [
    late("workspace:wuDoc/late"),
    late("workspace:wuDoc/d0"),
    late("workspace:wuDoc/late2"),
    late("workspace:wuDoc/d0"),
    late(WORKSPACE_SCALARS_STORE_KEY),
  ];

  it("coming after the call has ended, throws and reaches nothing", async () => {
    put("d0", ["seed"]);
    stragglersGo = new Promise((go) => setTimeout(go, 20));
    const res = await call("__wu.straggle");
    expect(res).toEqual({ isError: false, body: { ok: true } });
    const whenDone = fakeDb.statements.length;
    expect(await stragglers).toEqual(LATE);
    expect(fakeDb.statements.slice(whenDone)).toEqual([]);
    expect(items("d1")).toEqual(["mine"]);
    expect(fakeDb.entity(U, KIND, "d0")).toMatchObject({
      deleted: false,
      payload: { items: ["seed"] },
    });
    expect(fakeDb.entity(U, KIND, "late")).toBeUndefined();
    expect(fakeDb.blob(U, WORKSPACE_SCALARS_STORE_KEY)).toBeUndefined();
  });

  it("coming while the call's writes are being saved, throws: it is neither saved nor lost", async () => {
    put("d0", ["seed"]);
    let go!: () => void;
    stragglersGo = new Promise((resolve) => (go = resolve));
    // The save's first statement reads the rows it writes.
    fakeDb.beforeStatement = (s) => {
      if (s.verb === "select" && s.filters.some((f) => f.op === "in")) go();
    };
    const res = await call("__wu.straggle");
    expect(res).toEqual({ isError: false, body: { ok: true } });
    expect(await stragglers).toEqual(LATE);
    expect(items("d1")).toEqual(["mine"]);
    expect(fakeDb.entity(U, KIND, "d0")).toMatchObject({
      deleted: false,
      payload: { items: ["seed"] },
    });
    expect(fakeDb.entity(U, KIND, "late")).toBeUndefined();
    expect(fakeDb.entity(U, KIND, "late2")).toBeUndefined();
    expect(fakeDb.blob(U, WORKSPACE_SCALARS_STORE_KEY)).toBeUndefined();
  });
});

describe("blob patches and versioned updates write at once", () => {
  const userStateWrites = () =>
    fakeDb.statements.filter((s) => s.table === "user_state" && s.verb !== "select");

  it("after the rows written before them, in the handler's order", async () => {
    put("d0", []);
    put("d1", ["seed"]);
    const res = await call("__wu.row_then_immediate");
    expect(res).toEqual({ isError: false, body: { ok: true } });
    const writes = fakeDb.statements.filter((s) => s.verb !== "select");
    const at = (pred: (s: Statement) => boolean) => writes.findIndex(pred);
    const d1 = at((s) => writesTo(s, "d1"));
    const d0 = at((s) => writesTo(s, "d0"));
    const blob = at((s) => s.table === "user_state");
    expect(d1).toBeGreaterThanOrEqual(0);
    expect(d1).toBeLessThan(d0);
    expect(d0).toBeLessThan(blob);
    expect(items("d1")).toEqual(["seed", "mine"]);
    expect(items("d0")).toEqual(["versioned"]);
  });

  it("a conflict on the rows before them runs the handler again: the blob is written once", async () => {
    put("d0", []);
    put("d1", ["seed"]);
    meanwhile = (run) => {
      if (run === 1) theirs("d1", "theirs");
    };
    const res = await call("__wu.row_then_immediate");
    expect(res).toEqual({ isError: false, body: { ok: true } });
    expect(runs).toBe(2);
    expect(items("d1")).toEqual(["seed", "theirs", "mine"]);
    expect(items("d0")).toEqual(["versioned"]);
    expect(userStateWrites()).toHaveLength(1);
    expect(fakeDb.blob(U, WORKSPACE_SCALARS_STORE_KEY)?.payload).toEqual({ teamName: "Team 2" });
  });

  it("a conflict after a blob patch doesn't run it again: the error names what was saved", async () => {
    put("d1", ["seed"]);
    put("d2", ["seed"]);
    meanwhile = () => theirs("d2", "theirs");
    const res = await call("__wu.blob_then_row");
    expect(runs).toBe(1);
    expect(res).toEqual({
      isError: true,
      body: {
        error: `Only part of this call was saved: workspace:wuDoc/d1, ${WORKSPACE_SCALARS_STORE_KEY} were saved; workspace:wuDoc/d2 was not, because workspace:wuDoc/d2 changed while this call was running. Read them before calling it again.`,
      },
    });
    expect(items("d1")).toEqual(["seed", "mine"]);
    expect(items("d2")).toEqual(["seed", "theirs"]);
    expect(userStateWrites()).toHaveLength(1);
  });

  it("a handler that catches the failed save of its rows still runs again; nothing of that run is saved", async () => {
    put("d1", ["seed"]);
    meanwhile = (run) => {
      if (run === 1) theirs("d1", "theirs");
    };
    const res = await call("__wu.catch_flush");
    // Run 1 caught the conflict and returned; the unit kept it, so the call ran again.
    expect(res).toEqual({ isError: false, body: { caught: "" } });
    expect(runs).toBe(2);
    expect(items("d1")).toEqual(["seed", "theirs", "mine"]);
    expect(items("d3")).toEqual(["run 2"]);
    expect(fakeDb.statements.filter((s) => writesTo(s, "d3"))).toHaveLength(1);
    expect(userStateWrites()).toHaveLength(1);
    expect(fakeDb.blob(U, WORKSPACE_SCALARS_STORE_KEY)?.payload).toEqual({ teamName: "Team 2" });
  });
});

describe("a save that fails on a new row", () => {
  it("someone else made one of several new rows first: none of them is saved, and the error names the kind", async () => {
    fakeDb.beforeStatement = (s) => {
      if (s.verb !== "insert" || s.table !== "user_entities") return;
      // Between the save's read and its insert, someone makes the second row.
      put(String(s.rows![1].entity_id), ["theirs"]);
    };
    const res = await call("__wu.create_two");
    expect(res).toEqual({
      isError: true,
      body: {
        error:
          "Nothing was saved: workspace:wuDoc (a new row) changed while this call was running, 4 times. Call it again.",
      },
    });
    expect(runs).toBe(4);
    for (let run = 1; run <= 4; run++) {
      expect(fakeDb.entity(U, KIND, `n${run}a`)).toBeUndefined();
      expect(items(`n${run}b`)).toEqual(["theirs"]);
    }
  });
});

describe("outside an MCP call nothing changes", () => {
  it("server-store reads and writes go straight to the database, as they always have", async () => {
    put("d1", ["seed"]);
    // After a call run as a unit, so its unit can't leak into later code.
    await call("__wu.append", { id: "d1", item: "mine" });
    fakeDb.statements.length = 0;

    await serverUpsertEntity<Doc>(U, KIND, { id: "x1", items: [] });
    expect(items("x1")).toEqual([]);
    await serverDeleteEntity(U, KIND, "d1");
    expect(fakeDb.entity(U, KIND, "d1")).toMatchObject({ deleted: true, payload: {} });
    await serverBulkUpsertEntities<Doc>(U, KIND, [
      { id: "x2", items: ["2"] },
      { id: "x3", items: ["3"] },
    ]);
    expect(items("x3")).toEqual(["3"]);
    expect(await serverGetEntity<Doc>(U, KIND, "x2")).toEqual({ id: "x2", items: ["2"] });
    expect((await serverListEntities<Doc>(U, KIND)).map((d) => d.id)).toEqual(["x1", "x2", "x3"]);

    expect(
      fakeDb.statements.map((s) => ({ verb: s.verb, n: s.rows?.length, columns: s.columns }))
    ).toEqual([
      { verb: "upsert", n: 1, columns: undefined },
      { verb: "upsert", n: 1, columns: undefined },
      { verb: "upsert", n: 2, columns: undefined },
      { verb: "select", n: undefined, columns: "payload, deleted" },
      { verb: "select", n: undefined, columns: "entity_id, payload, deleted" },
    ]);
  });

  it("an mcpHandler called directly (not run as a unit) writes at once", async () => {
    put("d1", ["seed"]);
    const action = registry.resolve("__wu.append")!;
    let seenBeforeReturn: string[] | undefined;
    meanwhile = () => {
      seenBeforeReturn = items("d1");
    };
    await action.mcpHandler!({ id: "d1", item: "mine" }, makeContext(U, "mcp"));
    expect(seenBeforeReturn).toEqual(["seed"]);
    expect(items("d1")).toEqual(["seed", "mine"]);
    expect(fakeDb.statements.filter((s) => s.verb !== "select").map((s) => s.verb)).toEqual([
      "upsert",
    ]);
  });
});
