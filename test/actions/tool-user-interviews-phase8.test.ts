/**
 * tool.user_interviews.* after Phase 8, on both transports: themes counted
 * per participant (lib/interviews), add_interview dated by a day and put
 * first, update_interview and the generic workspace update renaming as the
 * page does (the old name replaced in the context, quotes and tags unless
 * replaceMentions is false), and a quote raised as an opportunity under a
 * picked node (redacted, the participant's name in it read as "the
 * participant", a former name too once a rename has replaced it, once
 * while that node exists, never an example).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async (_u: string, kind: string, id: string) => {
      return rows.get(`${kind}/${id}`) ?? null;
    }),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Interview,
  OpportunityTree,
  TreeNode,
  UserInterviewLog,
} from "@/lib/stores/workspace-types";
import {
  UI_ID,
  anonymiseInterviews,
  quoteOpportunitySource,
  themeCounts,
} from "@/lib/interviews/model";
import { OPPORTUNITY_TREE_ID, opportunityFromSource } from "@/lib/opportunity-tree/model";

import "@/lib/actions/tools/user-interviews";
import "@/lib/actions/workspace";

type Path = "handler" | "mcpHandler";
const TRANSPORTS: Path[] = ["handler", "mcpHandler"];
const KIND_UI = "workspace:userInterviewLog";
const KIND_OT = "workspace:opportunityTree";
const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };

const run = <T = Record<string, unknown>>(
  path: Path,
  verb: string,
  params: Record<string, unknown> = {}
) => {
  const action = registry.get(`tool.user_interviews.${verb}`)!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<T>;
};

function seed(path: Path, interviews: Interview[], nodes?: TreeNode[]) {
  const log: UserInterviewLog = { id: UI_ID, interviews };
  const tree: OpportunityTree | undefined = nodes && { id: OPPORTUNITY_TREE_ID, nodes };
  if (path === "handler") {
    useWorkspaceStore.setState({ userInterviewLogs: [log], opportunityTrees: tree ? [tree] : [] });
  } else {
    rows.set(`${KIND_UI}/${UI_ID}`, log);
    if (tree) rows.set(`${KIND_OT}/${OPPORTUNITY_TREE_ID}`, tree);
  }
}

const interviewsOf = (path: Path): Interview[] =>
  (path === "handler"
    ? (useWorkspaceStore.getState().userInterviewLogs ?? []).find((d) => d.id === UI_ID)
    : (rows.get(`${KIND_UI}/${UI_ID}`) as UserInterviewLog | undefined)
  )?.interviews ?? [];
const nodesOf = (path: Path): TreeNode[] =>
  (path === "handler"
    ? (useWorkspaceStore.getState().opportunityTrees ?? []).find(
        (d) => d.id === OPPORTUNITY_TREE_ID
      )
    : (rows.get(`${KIND_OT}/${OPPORTUNITY_TREE_ID}`) as OpportunityTree | undefined)
  )?.nodes ?? [];

const LOG: Interview[] = [
  {
    id: "i1",
    date: "2026-10-14",
    participant: "Ana Silva",
    quotes: [
      { id: "q1", text: "I export every Friday, mail me at ana@example.com", tags: ["reporting"] },
      { id: "q2", text: "Reports again", tags: ["Reporting", "pricing"] },
    ],
  },
  {
    id: "i2",
    date: "2026-10-15",
    participant: "Ben",
    quotes: [{ id: "q3", text: "Too pricey", tags: ["pricing"] }],
  },
  {
    id: "example-i",
    date: "2026-10-01",
    participant: "Demo",
    quotes: [{ id: "example-q", text: "Demo", tags: [] }],
  },
];

const TREE: TreeNode[] = [
  { id: "o1", kind: "outcome", text: "Weekly active teams", parentId: null },
  { id: "s1", kind: "solution", text: "A report", parentId: "o1" },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 27, 10, 0, 0));
  rows.clear();
  useWorkspaceStore.setState({ userInterviewLogs: [], opportunityTrees: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("registration", () => {
  it("adds send_quote_to_opportunity and update_interview as writes with a server path", () => {
    for (const verb of ["send_quote_to_opportunity", "update_interview"]) {
      const action = registry.get(`tool.user_interviews.${verb}`);
      expect(action?.category, verb).toBe("write");
      expect(action?.mcpHandler, verb).toBeTypeOf("function");
      expect(action?.requiresConfirmation, verb).toBe(false);
    }
  });

  it("documents that update_interview replaces the old name unless told not to", () => {
    const action = registry.get("tool.user_interviews.update_interview")!;
    expect(action.description).toContain("replaceMentions: false keeps them as typed");
    expect(action.description).toContain("renameTags: false keeps them as typed");
    expect(action.description).toContain("renamedTags");
    expect(action.paramsSchema.parse({ interviewId: "n" })).toEqual({ interviewId: "n" });
    // The generic update says it renames too, and where to choose.
    const generic = registry.get("workspace.user_interview_log.update")!;
    expect(generic.description).toContain("in the tags that hold it, in every interview");
    expect(generic.description).toContain("use tool.user_interviews.update_interview");
  });
});

describe.each(TRANSPORTS)("%s", (path) => {
  it("list_state counts themes per participant, as the library does", async () => {
    seed(path, LOG);
    const r = (await run(path, "list_state")) as {
      participants: number;
      themes: unknown[];
      topTags: unknown[];
      totalQuotes: number;
    };
    expect(r.participants).toBe(3);
    expect(r.totalQuotes).toBe(4);
    expect(r.themes).toEqual(themeCounts(LOG));
    expect(r.topTags).toEqual([
      { tag: "pricing", count: 2, participants: 2 },
      { tag: "reporting", count: 2, participants: 1 },
    ]);
  });

  it("add_interview takes a backdated day and goes first; never a later day", async () => {
    seed(path, LOG);
    const r = await run(path, "add_interview", {
      participant: " Cy ",
      date: "2026-10-20",
      context: "Call",
    });
    expect(r.added).toBe(true);
    expect(interviewsOf(path)[0]).toEqual({
      id: r.id,
      participant: "Cy",
      date: "2026-10-20",
      context: "Call",
      quotes: [],
    });
    const today = await run(path, "add_interview", { participant: "Dee" });
    expect(interviewsOf(path).find((i) => i.id === today.id)?.date).toBe("2026-10-27");
    // The user's today may be the server's tomorrow over MCP; never later.
    expect((await run(path, "add_interview", { participant: "E", date: "2026-10-28" })).added).toBe(
      path === "mcpHandler"
    );
    expect(await run(path, "add_interview", { participant: "F", date: "2026-10-29" })).toEqual({
      added: false,
      reason: "future_day",
    });
    expect(await run(path, "add_interview", { participant: "G", date: "2026-02-30" })).toEqual({
      added: false,
      reason: "not_a_day",
    });
  });

  it("add_quote stores each normalised tag once", async () => {
    seed(path, LOG);
    const r = await run(path, "add_quote", {
      interviewId: "i2",
      text: "x",
      tags: ["UX", " ux", ""],
    });
    expect(
      interviewsOf(path)
        .find((i) => i.id === "i2")
        ?.quotes.find((q) => q.id === r.id)?.tags
    ).toEqual(["ux"]);
  });

  it("raises a quote as an opportunity under the picked outcome, redacted and without the name", async () => {
    seed(path, LOG, TREE);
    const r = await run(path, "send_quote_to_opportunity", {
      interviewId: "i1",
      quoteId: "q1",
      parentId: "o1",
    });
    expect(r).toMatchObject({
      sent: true,
      parentId: "o1",
      text: "I export every Friday, mail me at [redacted:email]",
    });
    const added = nodesOf(path).find((n) => n.id === r.nodeId)!;
    const expected = opportunityFromSource(
      quoteOpportunitySource(LOG[0].quotes[0], LOG[0], "o1"),
      TREE,
      r.nodeId as string
    );
    expect(added).toEqual(expected);
    expect(added.evidence).toBe("From an interview on 2026-10-14");
    expect(JSON.stringify(added)).not.toContain("Ana");
    expect(interviewsOf(path)[0].quotes[0].sentTo).toEqual([
      { route: "opportunity", targetId: r.nodeId, at: expect.any(String) },
    ]);

    expect(
      await run(path, "send_quote_to_opportunity", { interviewId: "i1", quoteId: "q1" })
    ).toEqual({
      sent: false,
      reason: "already_sent",
      nodeId: r.nodeId,
    });
  });

  it("goes to the root with no parent, and again once its node is deleted", async () => {
    seed(path, LOG, []);
    const first = await run(path, "send_quote_to_opportunity", {
      interviewId: "i2",
      quoteId: "q3",
    });
    expect(first).toMatchObject({ sent: true, parentId: null });
    // Deleted on the tree: the quote can be sent again.
    if (path === "handler")
      useWorkspaceStore.setState({ opportunityTrees: [{ id: OPPORTUNITY_TREE_ID, nodes: [] }] });
    else rows.set(`${KIND_OT}/${OPPORTUNITY_TREE_ID}`, { id: OPPORTUNITY_TREE_ID, nodes: [] });
    const again = await run(path, "send_quote_to_opportunity", {
      interviewId: "i2",
      quoteId: "q3",
    });
    expect(again.sent).toBe(true);
    expect(interviewsOf(path).find((i) => i.id === "i2")?.quotes[0].sentTo).toEqual([
      { route: "opportunity", targetId: again.nodeId, at: expect.any(String) },
    ]);
  });

  it("sends the participant's own name typed in the quote as 'the participant'", async () => {
    const named: Interview = {
      id: "i9",
      date: "2026-10-20",
      participant: "Ana Silva",
      quotes: [{ id: "q9", text: "Ana Silva here. Ana wants it weekly", tags: [] }],
    };
    seed(path, [named], TREE);
    const r = await run(path, "send_quote_to_opportunity", { interviewId: "i9", quoteId: "q9" });
    expect(r).toMatchObject({
      sent: true,
      text: "The participant here. The participant wants it weekly",
    });
    expect(JSON.stringify(nodesOf(path))).not.toMatch(/Ana|Silva/);
  });

  // Logged under the real name, notes in first names, then pseudonymised.
  const NORA: Interview = {
    id: "n",
    date: "2026-10-20",
    participant: "Nora Orbit",
    context: "Nora Orbit runs the pilot; mail nora@example.com",
    quotes: [{ id: "qn", text: "Nora said the export is slow.", tags: ["exports"] }],
  };

  it("update_interview renames, carrying the new name into the context and quotes", async () => {
    seed(path, [NORA], TREE);
    expect(
      await run(path, "update_interview", { interviewId: "n", participant: " Customer 3 " })
    ).toEqual({ updated: true, id: "n", replaced: 2, renamedTags: [] });
    expect(interviewsOf(path)[0]).toEqual({
      ...NORA,
      participant: "Customer 3",
      context: "Customer 3 runs the pilot; mail nora@example.com",
      quotes: [{ ...NORA.quotes[0], text: "Customer 3 said the export is slow." }],
    });
    // The old name is kept nowhere, so the opportunity can't carry it.
    expect(JSON.stringify(interviewsOf(path))).not.toMatch(/Nora|Orbit/);
    const sent = await run(path, "send_quote_to_opportunity", { interviewId: "n", quoteId: "qn" });
    expect(sent).toMatchObject({ sent: true, text: "The participant said the export is slow." });
    expect(JSON.stringify(nodesOf(path))).not.toMatch(/Nora|Orbit|Customer/);
  });

  it("update_interview keeps the text as typed with replaceMentions false", async () => {
    seed(path, [NORA]);
    expect(
      await run(path, "update_interview", {
        interviewId: "n",
        participant: "Customer 3",
        replaceMentions: false,
      })
    ).toEqual({ updated: true, id: "n", replaced: 0, renamedTags: [] });
    expect(interviewsOf(path)[0]).toEqual({ ...NORA, participant: "Customer 3" });
  });

  it("update_interview edits the day and context as the page does, and refuses as it does", async () => {
    seed(path, [NORA]);
    const update = (p: Record<string, unknown>) =>
      run(path, "update_interview", { interviewId: "n", ...p });
    expect(await update({ date: "2026-10-01", context: "  " })).toEqual({
      updated: true,
      id: "n",
      replaced: 0,
      renamedTags: [],
    });
    expect(interviewsOf(path)[0]).toEqual({
      id: "n",
      date: "2026-10-01",
      participant: "Nora Orbit",
      quotes: NORA.quotes,
    });
    expect(await update({ participant: "   " })).toEqual({ updated: false, reason: "blank" });
    expect(await update({ date: "2026-10-29" })).toEqual({
      updated: false,
      reason: "future_day",
    });
    expect(await update({ date: "2026-02-30" })).toEqual({ updated: false, reason: "not_a_day" });
    expect(await run(path, "update_interview", { interviewId: "gone" })).toEqual({
      updated: false,
      reason: "not_found",
    });
    expect(interviewsOf(path)[0].participant).toBe("Nora Orbit");
  });

  // Her name as a tag too, on her quote and on another participant's.
  const TAGGED: Interview[] = [
    { ...NORA, quotes: [{ ...NORA.quotes[0], tags: ["exports", "nora orbit", "nora"] }] },
    {
      id: "b",
      date: "2026-10-21",
      participant: "Ben",
      quotes: [{ id: "qb", text: "Same here.", tags: ["nora orbit"] }],
    },
  ];
  const RENAMED: Interview = {
    ...NORA,
    participant: "Customer 3",
    context: "Customer 3 runs the pilot; mail nora@example.com",
    quotes: [
      {
        ...NORA.quotes[0],
        text: "Customer 3 said the export is slow.",
        tags: ["exports", "customer 3"],
      },
    ],
  };

  it("update_interview replaces the old name in her tags and in other interviews' tags", async () => {
    seed(path, TAGGED);
    expect(
      await run(path, "update_interview", { interviewId: "n", participant: "Customer 3" })
    ).toEqual({
      updated: true,
      id: "n",
      replaced: 2,
      // Each tag it renamed, for the agent to tell the user.
      renamedTags: [
        { from: "nora orbit", to: "customer 3", quotes: 2 },
        { from: "nora", to: "customer 3", quotes: 1 },
      ],
    });
    const [n, b] = interviewsOf(path);
    expect(n).toEqual(RENAMED);
    expect(b.quotes[0].tags).toEqual(["customer 3"]);
    expect(JSON.stringify(anonymiseInterviews(interviewsOf(path)))).not.toMatch(/nora|orbit/i);
  });

  it("update_interview keeps every tag as typed with renameTags false", async () => {
    // "summer" is a first name and, in Ben's tag, an ordinary word.
    const log: Interview[] = [
      {
        id: "u",
        date: "2026-10-20",
        participant: "Summer Lee",
        quotes: [{ id: "qu", text: "Slow in summer.", tags: ["exports"] }],
      },
      {
        id: "b",
        date: "2026-10-21",
        participant: "Ben",
        quotes: [{ id: "qb", text: "Pricey.", tags: ["summer sale"] }],
      },
    ];
    seed(path, log);
    expect(
      await run(path, "update_interview", {
        interviewId: "u",
        participant: "Customer 3",
        renameTags: false,
      })
    ).toEqual({ updated: true, id: "u", replaced: 1, renamedTags: [] });
    expect(interviewsOf(path)).toEqual([
      {
        ...log[0],
        participant: "Customer 3",
        quotes: [{ ...log[0].quotes[0], text: "Slow in Customer 3." }],
      },
      log[1],
    ]);
  });

  it("the generic workspace update renames a participant as update_interview does", async () => {
    const update = (patch: Record<string, unknown>) => {
      const action = registry.get("workspace.user_interview_log.update")!;
      return action[path]!(action.paramsSchema.parse({ id: UI_ID, patch }), ctx);
    };
    seed(path, TAGGED);
    const rename = TAGGED.map((i) => (i.id === "n" ? { ...i, participant: "Customer 3" } : i));
    expect(await update({ interviews: rename })).toEqual({ updated: true });
    const [n, b] = interviewsOf(path);
    expect(n).toEqual(RENAMED);
    expect(b.quotes[0].tags).toEqual(["customer 3"]);
    expect(JSON.stringify(anonymiseInterviews(interviewsOf(path)))).not.toMatch(/nora|orbit/i);
    // Control: a patch that keeps every name leaves the text as typed.
    seed(path, TAGGED);
    const edit = TAGGED.map((i) => (i.id === "n" ? { ...i, context: "Nora Orbit, again." } : i));
    expect(await update({ interviews: edit })).toEqual({ updated: true });
    expect(interviewsOf(path)).toEqual(edit);
  });

  it("never sends an example, an unknown quote, or under a node that can't hold it", async () => {
    seed(path, LOG, TREE);
    const send = (p: Record<string, unknown>) => run(path, "send_quote_to_opportunity", p);
    expect(await send({ interviewId: "example-i", quoteId: "example-q" })).toEqual({
      sent: false,
      reason: "example",
    });
    expect(await send({ interviewId: "i1", quoteId: "q3" })).toEqual({
      sent: false,
      reason: "not_found",
    });
    expect(await send({ interviewId: "nope", quoteId: "q1" })).toEqual({
      sent: false,
      reason: "not_found",
    });
    expect(await send({ interviewId: "i1", quoteId: "q1", parentId: "gone" })).toEqual({
      sent: false,
      reason: "parent_not_found",
    });
    expect(await send({ interviewId: "i1", quoteId: "q1", parentId: "s1" })).toEqual({
      sent: false,
      reason: "kind",
    });
    expect(nodesOf(path)).toEqual(TREE);
  });
});
