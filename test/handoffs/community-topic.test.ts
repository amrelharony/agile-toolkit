/**
 * The community-topic route (the tools plan's phase 3, P3.6): an item becomes
 * an open topic on a community of practice's backlog. It goes to the
 * community the source names, or to the only one; never to an example; not
 * twice, not past the topic list's cap and not past the row's size, each
 * refusal with its own sentence before anything is made. Undo takes the
 * topic back out.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  COMMUNITY_BRIEF_MAX,
  COMMUNITY_ITEM_MAX,
  ENTITY_ROW_MAX_BYTES,
  HANDOFF_ROUTE_IDS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type HandoffLink,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; apply: () => void; revert: () => void },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    a.apply();
  },
}));

import { registry } from "@/lib/actions/registry";
import "@/lib/actions/workspace/index";
import { HANDOFF_ROUTES, getHandoffRoute, liveLink } from "@/lib/handoffs/registry";
import { sendHandoff } from "@/lib/handoffs/send";
import type { HandoffSource } from "@/lib/handoffs/types";
import {
  COMMUNITY_TOPIC_FULL,
  COMMUNITY_TOPIC_GONE,
  COMMUNITY_TOPIC_NO_COMMUNITY,
  COMMUNITY_TOPIC_PICK,
  COMMUNITY_TOPIC_THERE,
  COMMUNITY_TOPIC_TOO_BIG,
  buildCommunityTopic,
  communityTopicHref,
  communityTopicProblemIn,
  communityTopicRoute,
} from "@/lib/handoffs/targets/community-topic";

const AT = "2026-11-30T09:00:00.000Z";

const community = (id: string, over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id,
  name: `Community ${id}`,
  kind: "community",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const GUILD = community("cop_guild", { name: "Testing guild" });
const CHAPTER = community("cop_chapter", { kind: "chapter" });

const src = (over: Partial<HandoffSource> = {}): HandoffSource => ({
  title: "How do we write criteria for a spike?",
  description: "Came up in the acceptance criteria training.",
  raisedBy: "Ana",
  sourceRef: { tool: "training-planner", id: "tq1", doc: "tplan_1" },
  ...over,
});

function linkStore() {
  let links: HandoffLink[] = [];
  return {
    get links() {
      return links;
    },
    getLinks: () => links,
    setLinks: (update: (cur: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      links = update(links);
    },
  };
}

const ws = () => useWorkspaceStore.getState();
const stored = (id: string) => ws().practiceCommunities?.find((c) => c.id === id);
const route = communityTopicRoute;

/** Whether the community's CRUD would save `entity` (its caps and fitsRow). */
const crudSaves = (entity: unknown) =>
  registry.get("workspace.practice_community.create")!.paramsSchema.safeParse({ entity }).success;

/**
 * A real community whose stored row is exactly `size` bytes, within its caps:
 * every member and charter item in 3-byte text, then a brief of 1-byte
 * characters to land on the size.
 */
function communityOfSize(size: number): PracticeCommunity {
  const sections: PracticeCommunity["sections"] = {};
  const row: PracticeCommunity = {
    ...GUILD,
    brief: "",
    sections,
    members: Array.from({ length: TOOL_LIST_MAX.communityMembers }, (_, i) => ({
      id: `m${i}`,
      name: "界".repeat(TOOL_TEXT_MAX.short),
      team: "界".repeat(TOOL_TEXT_MAX.short),
      role: "core" as const,
    })),
  };
  // The row's size is kept up to date as each item goes in, rather than
  // measured whole again for every one of its ~440 items (seconds on a
  // loaded runner): an item adds its own bytes and a comma, and a new list
  // adds its key, a colon and brackets, with a comma before all but the first.
  let bytes = jsonBytes(row);
  for (let n = 0; bytes < size - COMMUNITY_BRIEF_MAX; n++) {
    const key = `s${Math.floor(n / TOOL_LIST_MAX.sectionItems)}`;
    const item = { id: `i${n}`, text: "界".repeat(COMMUNITY_ITEM_MAX) };
    bytes += jsonBytes(item) + (sections[key] ? 1 : jsonBytes(key) + 3 + (n > 0 ? 1 : 0));
    (sections[key] ??= []).push(item);
  }
  expect(bytes).toBe(jsonBytes(row));
  expect(Object.keys(sections).length).toBeLessThanOrEqual(TOOL_LIST_MAX.sections);
  return { ...row, brief: "x".repeat(size - bytes) };
}

beforeEach(() => {
  undo.last = null;
  useWorkspaceStore.setState({ practiceCommunities: [GUILD] });
});

describe("the community-topic route", () => {
  it("is registered for its route id, named for the menu and the toast", () => {
    expect(HANDOFF_ROUTE_IDS).toContain("community-topic");
    expect(HANDOFF_ROUTES["community-topic"]).toBe(route);
    expect(getHandoffRoute("community-topic").id).toBe("community-topic");
    expect(route.label).toBe("Community topic");
    expect(route.doneLabel).toBe("Added to the community's topics");
    expect(route.targetToolId).toBe("community-of-practice");
    expect(communityTopicHref("t 1")).toBe("/community-of-practice?topic=t%201");
    expect(route.targetHref("t1")).toBe("/community-of-practice?topic=t1");
  });

  it("adds an open topic with no votes to the only community, keeping where it came from", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T08:00:00.000Z"));
    try {
      const store = linkStore();
      const link = sendHandoff("community-topic", src(), store)!;
      expect(link.route).toBe("community-topic");
      const guild = stored(GUILD.id)!;
      expect(guild.topics).toEqual([
        {
          id: link.targetId,
          title: "How do we write criteria for a spike?",
          detail: "Came up in the acceptance criteria training.",
          proposedBy: "Ana",
          votes: 0,
          status: "open",
          createdAt: "2026-12-01T08:00:00.000Z",
          sourceRef: { tool: "training-planner", id: "tq1", doc: "tplan_1" },
        },
      ]);
      // The community's updatedAt is stamped; the rest of it is as it was.
      expect(guild.updatedAt).toBe("2026-12-01T08:00:00.000Z");
      expect({ ...guild, topics: undefined, updatedAt: AT }).toEqual({
        ...GUILD,
        topics: undefined,
      });
      expect(route.exists(link.targetId)).toBe(true);
      expect(route.isDone?.(link.targetId)).toBe(false);
      expect(liveLink(store.links, "community-topic")).toEqual(link);
      expect(undo.last!.label).toBe(route.doneLabel);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cuts the title and detail to their caps, and leaves out what the source hasn't", () => {
    const topic = buildCommunityTopic(
      src({ title: `  Long   ${"x".repeat(300)}`, description: "y".repeat(900), raisedBy: " " }),
      "t1",
      AT
    );
    expect(topic.title).toHaveLength(TOOL_TEXT_MAX.short);
    expect(topic.title.startsWith("Long x")).toBe(true);
    expect(topic.detail).toHaveLength(TOOL_TEXT_MAX.capture);
    expect("proposedBy" in topic).toBe(false);
    expect("detail" in buildCommunityTopic(src({ description: undefined }), "t2", AT)).toBe(false);
  });

  it("never cuts a character in half, so the community still saves and syncs", () => {
    // An emoji is two UTF-16 units: one that straddles a cap goes whole.
    const over = (max: number) => `${"a".repeat(max - 1)}😀 and more`;
    const topic = buildCommunityTopic(
      src({
        title: over(TOOL_TEXT_MAX.short),
        description: over(TOOL_TEXT_MAX.capture),
        raisedBy: over(TOOL_TEXT_MAX.short),
      }),
      "t1",
      AT
    );
    expect(topic.title).toBe("a".repeat(TOOL_TEXT_MAX.short - 1));
    expect(topic.detail).toBe("a".repeat(TOOL_TEXT_MAX.capture - 1));
    expect(topic.proposedBy).toBe("a".repeat(TOOL_TEXT_MAX.short - 1));
    // A whole emoji under the cap stays.
    expect(buildCommunityTopic(src({ title: "Pairing 😀" }), "t2", AT).title).toBe("Pairing 😀");
    // No lone surrogate reaches the row: JSON keeps it as "\ud83d", which jsonb refuses.
    const json = JSON.stringify(topic);
    expect(json).not.toMatch(/\\ud[89a-f][0-9a-f]{2}/i);
    expect(JSON.parse(json)).toEqual(topic);
    const parsed = registry
      .get("workspace.practice_community.create")!
      .paramsSchema.safeParse({ entity: { ...GUILD, topics: [topic] } });
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  });

  it("goes to the community the source names, among several", () => {
    useWorkspaceStore.setState({ practiceCommunities: [GUILD, CHAPTER] });
    const link = sendHandoff("community-topic", src({ community: CHAPTER.id }), linkStore())!;
    expect(stored(CHAPTER.id)?.topics?.map((t) => t.id)).toEqual([link.targetId]);
    expect(stored(GUILD.id)?.topics).toBeUndefined();
  });

  it("says why it can't go, and sends nothing", () => {
    // No community yet, or only an example one.
    useWorkspaceStore.setState({ practiceCommunities: [] });
    expect(route.problem?.(src())).toBe(COMMUNITY_TOPIC_NO_COMMUNITY);
    expect(COMMUNITY_TOPIC_NO_COMMUNITY).toBe(
      "Start a community in the Community of Practice Kit first."
    );
    useWorkspaceStore.setState({ practiceCommunities: [community(exampleId("cop"))] });
    expect(route.problem?.(src())).toBe(COMMUNITY_TOPIC_NO_COMMUNITY);
    // Several, and the source names none, or one that is gone.
    useWorkspaceStore.setState({ practiceCommunities: [GUILD, CHAPTER] });
    expect(route.problem?.(src())).toBe(COMMUNITY_TOPIC_PICK);
    expect(COMMUNITY_TOPIC_PICK).toBe("Pick which community this is for.");
    expect(route.problem?.(src({ community: "cop_gone" }))).toBe(COMMUNITY_TOPIC_GONE);
    expect(COMMUNITY_TOPIC_GONE).toBe("That community isn't there any more. Pick another.");
    expect(route.problem?.(src({ community: GUILD.id }))).toBeNull();
    const store = linkStore();
    expect(sendHandoff("community-topic", src(), store)).toBeNull();
    expect(store.links).toEqual([]);
    expect(undo.last).toBeNull();
    // Called directly, the route still refuses rather than guess a community.
    expect(() => route.send(src())).toThrow(COMMUNITY_TOPIC_PICK);
  });

  it("refuses a topic the community already has, ignoring case and spacing", () => {
    const topic = { ...buildCommunityTopic(src(), "t1", AT) };
    useWorkspaceStore.setState({ practiceCommunities: [{ ...GUILD, topics: [topic] }] });
    expect(route.problem?.(src({ title: "  how do we WRITE criteria  for a spike? " }))).toBe(
      COMMUNITY_TOPIC_THERE
    );
    expect(COMMUNITY_TOPIC_THERE).toBe("That community already has this topic.");
    expect(route.problem?.(src({ title: "Something else" }))).toBeNull();
  });

  it("refuses a long question sent again, though the stored title was cut", () => {
    // A Training Planner question can be 500 characters; a topic's title holds 200.
    const title = `How do we ${"plan ".repeat(60)}`.trim();
    expect(title.length).toBeGreaterThan(TOOL_TEXT_MAX.short);
    const first = sendHandoff("community-topic", src({ title }), linkStore())!;
    expect(stored(GUILD.id)?.topics?.map((t) => t.id)).toEqual([first.targetId]);
    expect(stored(GUILD.id)?.topics?.[0].title.length).toBeLessThanOrEqual(TOOL_TEXT_MAX.short);
    // From another plan, or after its link was lost: the same question, refused.
    expect(
      route.problem?.(src({ title, sourceRef: { tool: "training-planner", id: "tq9" } }))
    ).toBe(COMMUNITY_TOPIC_THERE);
    expect(sendHandoff("community-topic", src({ title }), linkStore())).toBeNull();
    expect(stored(GUILD.id)?.topics).toHaveLength(1);
  });

  it("refuses one more topic past the list's cap", () => {
    const topics = Array.from({ length: TOOL_LIST_MAX.communityTopics }, (_, i) =>
      buildCommunityTopic(src({ title: `Topic ${i}` }), `t${i}`, AT)
    );
    useWorkspaceStore.setState({ practiceCommunities: [{ ...GUILD, topics }] });
    expect(route.problem?.(src())).toBe(COMMUNITY_TOPIC_FULL);
    expect(COMMUNITY_TOPIC_FULL).toBe("That community's topic list is full.");
    useWorkspaceStore.setState({
      practiceCommunities: [{ ...GUILD, topics: topics.slice(1) }],
    });
    expect(route.problem?.(src())).toBeNull();
  });

  it("refuses a topic the community's one row can't hold, before anything is made", () => {
    // A community the CRUD still saves, 50 bytes short of the row's limit.
    const full = communityOfSize(ENTITY_ROW_MAX_BYTES - 50);
    expect(jsonBytes(full)).toBe(ENTITY_ROW_MAX_BYTES - 50);
    expect(crudSaves(full)).toBe(true);
    useWorkspaceStore.setState({ practiceCommunities: [full] });
    const tiny = src({
      title: "x",
      description: undefined,
      raisedBy: undefined,
      sourceRef: undefined,
    });
    expect(route.problem?.(tiny)).toBe(COMMUNITY_TOPIC_TOO_BIG);
    expect(COMMUNITY_TOPIC_TOO_BIG).toBe(
      "That community is too big to save another topic. Shorten or remove some of its lines."
    );
    const store = linkStore();
    expect(sendHandoff("community-topic", src(), store)).toBeNull();
    expect(store.links).toEqual([]);
    expect(undo.last).toBeNull();
    expect(stored(full.id)).toEqual(full);
    // Called directly, the route refuses the same way.
    expect(() => route.send(src())).toThrow(COMMUNITY_TOPIC_TOO_BIG);

    // The check measures what a send writes: exactly up to the limit goes, a byte more doesn't.
    const probe = communityOfSize(ENTITY_ROW_MAX_BYTES - 4000);
    const grows =
      jsonBytes({
        ...probe,
        topics: [buildCommunityTopic(src(), crypto.randomUUID(), AT)],
        updatedAt: AT,
      }) - jsonBytes(probe);
    useWorkspaceStore.setState({
      practiceCommunities: [communityOfSize(ENTITY_ROW_MAX_BYTES - grows + 1)],
    });
    expect(route.problem?.(src())).toBe(COMMUNITY_TOPIC_TOO_BIG);
    const edge = communityOfSize(ENTITY_ROW_MAX_BYTES - grows);
    useWorkspaceStore.setState({ practiceCommunities: [edge] });
    expect(route.problem?.(src())).toBeNull();
    expect(sendHandoff("community-topic", src(), linkStore())).not.toBeNull();
    expect(jsonBytes(stored(edge.id))).toBe(ENTITY_ROW_MAX_BYTES);
    expect(crudSaves(stored(edge.id))).toBe(true);
  });

  it("is done once the community marks the topic done, and gone once it is removed", () => {
    const link = sendHandoff("community-topic", src(), linkStore())!;
    const guild = stored(GUILD.id)!;
    useWorkspaceStore.setState({
      practiceCommunities: [
        { ...guild, topics: guild.topics!.map((t) => ({ ...t, status: "done" as const })) },
      ],
    });
    expect(route.isDone?.(link.targetId)).toBe(true);
    useWorkspaceStore.setState({ practiceCommunities: [{ ...guild, topics: [] }] });
    expect(route.exists(link.targetId)).toBe(false);
    expect(route.isDone?.(link.targetId)).toBe(false);
  });

  it("never finds a topic on an example community", () => {
    const example = community(exampleId("cop"), {
      topics: [buildCommunityTopic(src(), "t-example", AT)],
    });
    useWorkspaceStore.setState({ practiceCommunities: [GUILD, example] });
    expect(route.exists("t-example")).toBe(false);
  });

  it("counts only the communities and topics the kit shows, and writes the stored row back whole", () => {
    // A synced or imported row with an id and no name: the kit's reader drops it.
    const nameless = { ...community("cop_nameless"), name: "" };
    useWorkspaceStore.setState({ practiceCommunities: [GUILD, nameless] });
    expect(route.problem?.(src())).toBeNull();
    expect(route.problem?.(src({ community: nameless.id }))).toBe(COMMUNITY_TOPIC_GONE);
    const link = sendHandoff("community-topic", src(), linkStore())!;
    expect(stored(GUILD.id)?.topics?.map((t) => t.id)).toEqual([link.targetId]);
    expect(stored(nameless.id)).toEqual(nameless);
    // With only that row, there is no community to send to.
    useWorkspaceStore.setState({ practiceCommunities: [nameless] });
    expect(route.problem?.(src())).toBe(COMMUNITY_TOPIC_NO_COMMUNITY);

    // A done topic with no title isn't shown, so a link to it is neither live nor done.
    const blank = {
      ...buildCommunityTopic(src(), "t-blank", AT),
      title: "",
      status: "done" as const,
    };
    const unread = { ...GUILD, topics: [blank], extra: "kept" } as PracticeCommunity;
    useWorkspaceStore.setState({ practiceCommunities: [unread] });
    expect(route.exists("t-blank")).toBe(false);
    expect(route.isDone?.("t-blank")).toBe(false);
    // A field or topic the reader doesn't know survives a send.
    const sent = sendHandoff("community-topic", src(), linkStore())!;
    expect(stored(GUILD.id)).toEqual({
      ...unread,
      topics: [blank, expect.objectContaining({ id: sent.targetId })],
      updatedAt: expect.any(String),
    });
  });

  it("Undo takes the topic out, leaving the community's other topics, odd ones too, as they were", () => {
    const odd = { title: "An entry with no id" } as never;
    const kept = buildCommunityTopic(src({ title: "Kept" }), "t-kept", AT);
    useWorkspaceStore.setState({ practiceCommunities: [{ ...GUILD, topics: [kept, odd] }] });
    const store = linkStore();
    const link = sendHandoff("community-topic", src(), store)!;
    expect(stored(GUILD.id)?.topics).toHaveLength(3);
    undo.last!.revert();
    expect(stored(GUILD.id)?.topics).toEqual([kept, odd]);
    expect(route.exists(link.targetId)).toBe(false);
    expect(store.links).toEqual([]);
    // Removing a topic that isn't there changes nothing.
    route.remove("t-none");
    expect(stored(GUILD.id)?.topics).toEqual([kept, odd]);
  });
});

describe("the route's check over any rows (communityTopicProblemIn)", () => {
  it("refuses what the route refuses, on rows that aren't the browser's store", () => {
    // The browser's store holds nothing: the rows given are what's read.
    useWorkspaceStore.setState({ practiceCommunities: [] });
    expect(communityTopicProblemIn([], src())).toBe(COMMUNITY_TOPIC_NO_COMMUNITY);
    expect(communityTopicProblemIn([GUILD], src())).toBeNull();
    expect(communityTopicProblemIn([GUILD, CHAPTER], src())).toBe(COMMUNITY_TOPIC_PICK);
    expect(communityTopicProblemIn([GUILD, CHAPTER], src({ community: CHAPTER.id }))).toBeNull();
    expect(communityTopicProblemIn([GUILD], src({ community: "cop_gone" }))).toBe(
      COMMUNITY_TOPIC_GONE
    );
    // An example is never a target, by name or as the only one.
    const example = { ...GUILD, id: exampleId("cop") };
    expect(communityTopicProblemIn([example], src())).toBe(COMMUNITY_TOPIC_NO_COMMUNITY);
    const there = {
      ...GUILD,
      topics: [
        buildCommunityTopic(src({ title: "  HOW do we write criteria   for a spike? " }), "t1", AT),
      ],
    };
    expect(communityTopicProblemIn([there], src())).toBe(COMMUNITY_TOPIC_THERE);
    const full = {
      ...GUILD,
      topics: Array.from({ length: TOOL_LIST_MAX.communityTopics }, (_, i) =>
        buildCommunityTopic(src({ title: `Topic ${i}` }), `t${i}`, AT)
      ),
    };
    expect(communityTopicProblemIn([full], src())).toBe(COMMUNITY_TOPIC_FULL);
    const big = communityOfSize(ENTITY_ROW_MAX_BYTES - 50);
    expect(communityTopicProblemIn([big], src())).toBe(COMMUNITY_TOPIC_TOO_BIG);
    // The route itself reads the store through the same check.
    useWorkspaceStore.setState({ practiceCommunities: [there] });
    expect(route.problem?.(src())).toBe(COMMUNITY_TOPIC_THERE);
  });
});
