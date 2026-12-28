import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Workspace } from "@/lib/stores/workspace-types";
import { getToolById } from "@/lib/constants/tools";
import { agendaProblems } from "@/lib/open-space/model";
import { handOver, ownedWork, renameOwner, undoOwners } from "@/lib/team/owned-work";

/** One open and one closed (or sent) item of Ana's in every place, beside one of Ben's. */
const AT = "2026-12-01T09:00:00.000Z";
const mine = { owner: "Ana" };
const row = (id: string, more: object) => ({ id, title: id, name: id, text: id, ...mine, ...more });
const card = (id: string, more: object) => ({ id, text: id, title: id, assignee: "Ana", ...more });

const doc = (more: object) => [{ id: "d1", title: "d1", ...more }];
const everywhere = () =>
  ({
    teamMembers: [],
    stories: [
      row("open", { status: "todo" }),
      row("shut", { status: "done" }),
      row("ben", { status: "todo", owner: "Ben" }),
      row("example-1", { status: "todo" }),
    ],
    kanbanBoards: doc({
      cards: [card("open", { column: "doing" }), card("shut", { column: "done" })],
    }),
    impediments: [row("open", { raisedAt: AT }), row("shut", { raisedAt: AT, resolvedAt: AT })],
    retroBoards: [
      {
        id: "old",
        cards: [
          card("was", { isActionItem: true }),
          card("shut", { isActionItem: true, done: true }),
          // Not an action: a name on a plain card isn't work.
          card("note", { isActionItem: false }),
        ],
      },
      { id: "new", cards: [card("open", { isActionItem: true, carriedFrom: "was" })] },
    ],
    risks: [row("open", { status: "mitigating" }), row("shut", { status: "closed" })],
    dependencyMaps: doc({
      nodes: [],
      edges: [row("open", {}), row("shut", { status: "resolved" })],
    }),
    okrs: [row("open", { quarter: "2026-Q4" }), row("shut", { quarter: "2026-Q3" })],
    epicRoadmaps: doc({ epics: [row("open", { progress: 40 }), row("shut", { progress: 100 })] }),
    improvements: [
      {
        ...row("open", { status: "open" }),
        steps: [row("open", { status: "planned" }), row("shut", { status: "done" })],
      },
      { ...row("shut", { status: "closed" }), steps: [] },
    ],
    meetingNotes: doc({
      items: [row("open", { status: "open" }), row("shut", { status: "sent" })],
    }),
    exampleMaps: doc({
      questions: [row("open", { status: "open" }), row("shut", { status: "answered" })],
    }),
    postMortemLogs: doc({
      postmortems: [
        {
          id: "p1",
          actions: [row("open", { status: "in_progress" }), row("shut", { status: "done" })],
        },
      ],
    }),
    designSprints: doc({
      sprint: {
        id: "x",
        days: [{ day: 1, tasks: [row("open", { done: false }), row("shut", { done: true })] }],
      },
    }),
    openSpaceEvents: [
      {
        id: "soon",
        status: "open",
        sessions: [
          // Its owner is who convenes it.
          row("open", { actions: [row("open", {}), row("shut", { sentTo: [{ route: "x" }] })] }),
        ],
      },
      { id: "over", status: "closed", sessions: [row("shut", {})] },
      // Its day has passed, and nobody pressed "Close the event".
      { id: "held", status: "open", date: "2026-11-10", sessions: [row("shut", { actions: [] })] },
    ],
    reteamings: doc({
      status: "planned",
      checklist: [row("open", { when: "before" }), row("shut", { when: "before", done: true })],
    }),
    workshopRuns: doc({
      status: "open",
      sections: { a: [row("open", {})], b: [row("shut", { sentTo: [{ route: "x" }] })] },
    }),
    kickoffs: doc({ status: "draft", sections: { people: [row("shut", {})] } }),
    strategyMaps: [
      { id: "tree", format: "dibb", nodes: [row("open", {}), row("shut", { status: "dropped" })] },
      { id: "map", format: "impact-map", nodes: [row("open", {})] },
    ],
    productMetrics: [row("open", {})],
    adkarDocs: doc({ initiatives: [row("open", {})] }),
    featureFlags: [row("open", { status: "on" }), row("shut", { status: "retired" })],
    flakyTestBoards: doc({
      tests: [row("open", { status: "active" }), row("shut", { status: "fixed" })],
    }),
    vulnBurndowns: doc({
      vulns: [row("open", { status: "open" }), row("shut", { status: "resolved" })],
    }),
    controlMaps: doc({ controls: [row("open", { status: "verified" })] }),
    runbookScorers: doc({ runbooks: [row("open", {})] }),
    vectorCollections: [row("open", {})],
  }) as unknown as Workspace;

/** Every owner in the workspace, by where it is: "stories.0.owner" → "Ana". */
function ownersIn(at: unknown, path = ""): Record<string, string> {
  if (at === null || typeof at !== "object") return {};
  return Object.entries(at).reduce<Record<string, string>>((out, [k, v]) => {
    const here = path ? `${path}.${k}` : k;
    if ((k === "owner" || k === "assignee") && typeof v === "string") out[here] = v;
    return { ...out, ...ownersIn(v, here) };
  }, {});
}
const idAt = (ws: Workspace, path: string) =>
  path
    .split(".")
    .slice(0, -1)
    .reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], ws) as { id: string };
const after = (ws: Workspace, patch: Partial<Workspace>) => ({ ...ws, ...patch });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T10:00:00"));
});
afterEach(() => vi.useRealTimers());

describe("what someone owns", () => {
  it("counts open and closed items by tool, each tool by its real id", () => {
    const work = ownedWork(everywhere(), { name: " ana" });
    for (const t of work.tools) expect(getToolById(t.toolId), t.toolId).toBeDefined();
    const count = (toolId: string) =>
      work.tools
        .filter((t) => t.toolId === toolId)
        .map((t) => `${t.open} open, ${t.closed} closed ${t.many}`);
    expect(count("sprint")).toEqual(["1 open, 1 closed stories"]);
    // One action carried on to the next board is one action, not two; so is a
    // line sent to the tool where it is worked on.
    expect(count("retro-actions")).toEqual(["1 open, 1 closed actions"]);
    expect(count("notes-to-actions")).toEqual(["1 open, 0 closed items"]);
    expect(count("open-space")).toEqual(["1 open, 2 closed sessions", "1 open, 0 closed actions"]);
    expect(count("liberating-structures")).toEqual(["1 open, 0 closed lines"]);
    expect(count("improve")).toEqual(["1 open, 1 closed improvements", "1 open, 1 closed steps"]);
    expect(count("okrs")).toEqual(["1 open, 1 closed objectives"]);
    expect(count("impact-map")).toEqual(["1 open, 0 closed parts"]);
    expect(count("strategy-tree")).toEqual(["1 open, 1 closed parts"]);
    expect(count("kickoff")).toEqual(["0 open, 1 closed lines"]);
    expect(work.open).toBe(work.tools.reduce((n, t) => n + t.open, 0));
  });

  it("counts what was sent on when nothing else is left under the name", () => {
    // A bug report has no owner, so the note is the only place with the name.
    const sent = [row("a", { status: "sent" }), row("b", { status: "sent" })];
    const ws = { meetingNotes: doc({ items: sent }) } as unknown as Workspace;
    expect(ownedWork(ws, { name: "Ana" })).toMatchObject({ open: 0, closed: 2 });
    expect(handOver(ws, { id: "m1", name: "Ana" }, { to: "nobody" }).patch).toEqual({});
  });

  it("is nothing for a stranger, a blank name, or an empty workspace", () => {
    for (const name of ["Zoe", "", "  "])
      expect(ownedWork(everywhere(), { name }).tools).toEqual([]);
    const empty = { stories: [], retroBoards: [{ id: "b", cards: [] }] } as unknown as Workspace;
    expect(ownedWork(empty, { name: "Ana" })).toEqual({ open: 0, closed: 0, tools: [] });
  });
});

describe("a new name", () => {
  it("goes through every place, closed items and copies too, and nothing else", () => {
    const ws = everywhere();
    const { patch, moves } = renameOwner(ws, "Ana", "Anna ");
    const before = ownersIn(ws);
    const now = ownersIn(after(ws, patch));
    for (const [path, owner] of Object.entries(before)) {
      const kept = owner === "Ben" || ["note", "example-1"].includes(idAt(ws, path).id);
      expect(now[path], path).toBe(kept ? owner : "Anna");
    }
    const work = ownedWork(ws, { name: "Ana" });
    // The carried action's first card and the three sent lines go along uncounted.
    expect(moves.size).toBe(work.open + work.closed + 4);
    expect(after(ws, undoOwners(after(ws, patch), moves))).toEqual(ws);
  });

  it("keeps who convenes two sessions at once one person", () => {
    // Two spaces at 10:00, one session in each.
    const session = (col: string, owner: string) => ({ id: col, text: col, owner, col, row: "10" });
    const event = {
      id: "e1",
      status: "open",
      slots: [{ id: "10", label: "10:00" }],
      spaces: [
        { id: "a", name: "Room A" },
        { id: "b", name: "Room B" },
      ],
      sessions: [session("a", "Priya"), session("b", "Priya Shah")],
    };
    const ws = { openSpaceEvents: [event] } as unknown as Workspace;
    const clash = (w: Workspace) =>
      agendaProblems(w.openSpaceEvents![0]).some((p) => p.kind === "convener");
    expect(clash(ws)).toBe(false);
    expect(clash(after(ws, renameOwner(ws, "Priya", "Priya Shah").patch))).toBe(true);
  });

  it("writes no collection it has nothing to change in", () => {
    const ws = everywhere();
    expect(renameOwner(ws, "Zoe", "Zoë")).toEqual({ patch: {}, moves: new Map() });
    expect(Object.keys(renameOwner(ws, "Ben", "Benny").patch)).toEqual(["stories"]);
  });
});

describe("someone leaves", () => {
  const ana = { id: "m1", name: "Ana" };

  it("hands over open work only, everywhere, and Undo puts it back", () => {
    const ws = everywhere();
    const { patch, moves } = handOver(ws, ana, { to: "person", name: "Ben" });
    const now = ownersIn(after(ws, patch));
    for (const [path, owner] of Object.entries(ownersIn(ws))) {
      expect(now[path], path).toBe(idAt(ws, path).id === "open" ? "Ben" : owner);
    }
    expect(after(ws, undoOwners(after(ws, patch), moves))).toEqual(ws);
  });

  it("clears the owner: the field goes, but a retro card keeps an empty one", () => {
    const ws = everywhere();
    const { patch, moves } = handOver(ws, ana, { to: "nobody" });
    expect("owner" in patch.stories![0]).toBe(false);
    expect("assignee" in patch.kanbanBoards![0].cards[0]).toBe(false);
    expect(patch.retroBoards![1].cards[0].assignee).toBe("");
    expect(after(ws, undoOwners(after(ws, patch), moves))).toEqual(ws);
  });

  it("turns an item that pointed at their id into their name, so it isn't orphaned", () => {
    const ws = {
      stories: [
        { id: "a", title: "a", status: "todo", owner: "m1" },
        { id: "b", title: "b", status: "done", owner: "m1" },
        { id: "c", title: "c", status: "todo", owner: "Ana" },
      ],
    } as unknown as Workspace;
    const { patch, moves } = handOver(ws, ana, { to: "stay" });
    expect(patch.stories!.map((s) => s.owner)).toEqual(["Ana", "Ana", "Ana"]);
    expect(moves.size).toBe(2);
    expect(undoOwners(after(ws, patch), moves).stories!.map((s) => s.owner)).toEqual([
      "m1",
      "m1",
      "Ana",
    ]);
  });

  it("Undo leaves an item someone has given away since", () => {
    const ws = everywhere();
    const { patch, moves } = handOver(ws, ana, { to: "person", name: "Ben" });
    const later = after(ws, patch);
    later.stories = later.stories.map((s) => (s.id === "open" ? { ...s, owner: "Cy" } : s));
    const back = after(later, undoOwners(later, moves));
    expect(back.stories.map((s) => s.owner)).toEqual(["Cy", "Ana", "Ben", "Ana"]);
    expect(back.risks[0].owner).toBe("Ana");
  });
});
