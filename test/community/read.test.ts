/**
 * lib/community/read.ts — communities of practice as other tools read them
 * (a contract module, frozen after the base): the Training Planner plans
 * from a topic it finds here, and every reader goes through readCommunities.
 */

import { describe, expect, it } from "vitest";
import { findTopic, readCommunities, realCommunities } from "@/lib/community/read";
import {
  COMMUNITY_ITEM_MAX,
  TOOL_LIST_MAX,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { LATER, PRACTICE_COMMUNITY } from "../stores/phase44-fixtures";

const community = (over: Record<string, unknown> = {}) => ({ ...PRACTICE_COMMUNITY, ...over });
const pulse = PRACTICE_COMMUNITY.pulses![0];

describe("readCommunities", () => {
  it("keeps a full community as it is", () => {
    expect(readCommunities([PRACTICE_COMMUNITY])).toEqual([PRACTICE_COMMUNITY]);
  });

  it("reads nothing from what isn't a list, and drops a row with no id or no name", () => {
    expect(readCommunities(undefined)).toEqual([]);
    expect(readCommunities({ id: "cop_1" })).toEqual([]);
    expect(
      readCommunities([
        null,
        community({ id: "" }),
        community({ name: "" }),
        community({ name: 3 }),
      ])
    ).toEqual([]);
  });

  it("reads an unknown kind, status or role as the first one", () => {
    const [read] = readCommunities([
      community({
        kind: "club",
        status: "asleep",
        members: [{ id: "m1", name: "Ana", role: "boss" }],
      }),
    ]);
    expect(read.kind).toBe("community");
    expect(read.status).toBe("forming");
    expect(read.members).toEqual([{ id: "m1", name: "Ana", role: "core" }]);
  });

  it("keeps a pulse only with five whole counts from 0 to 999 for every question", () => {
    const bad = [
      { ...pulse, id: "p2", counts: { ...pulse.counts, value: [0, 0, 1, 4] } },
      { ...pulse, id: "p3", counts: { ...pulse.counts, voice: [0, 0, 1, 4, 1000] } },
      { ...pulse, id: "p4", counts: { ...pulse.counts, use: [0, 0.5, 1, 4, 1] } },
      { ...pulse, id: "p5", counts: { value: pulse.counts.value } },
      { ...pulse, id: "p6", source: "poll" },
      { ...pulse, id: "p7", at: "yesterday" },
    ];
    const [read] = readCommunities([community({ pulses: [pulse, ...bad] })]);
    expect(read.pulses).toEqual([pulse]);
  });

  it("keeps a topic only with an id and a title, its votes whole from 0 to 999", () => {
    const [read] = readCommunities([
      community({
        topics: [
          {
            id: "t1",
            title: "Keep",
            votes: 1000,
            status: "later",
            createdAt: LATER,
            sourceRef: { tool: "x" },
          },
          { id: "t2", title: "" },
          { title: "No id" },
        ],
      }),
    ]);
    expect(read.topics).toEqual([
      { id: "t1", title: "Keep", votes: 0, status: "open", createdAt: LATER },
    ]);
  });

  it("caps the lists and cuts the charter's items", () => {
    const topics = Array.from({ length: TOOL_LIST_MAX.communityTopics + 3 }, (_, i) => ({
      id: `t${i}`,
      title: "T",
      votes: 0,
      status: "open",
      createdAt: LATER,
    }));
    const coordinators = ["A", "B", "C", "D", ""];
    const [read] = readCommunities([
      community({
        topics,
        coordinators,
        sections: {
          purpose: [{ id: "p1", text: "x".repeat(COMMUNITY_ITEM_MAX + 9) }],
          "Not ok": [],
        },
      }),
    ]);
    expect(read.topics).toHaveLength(TOOL_LIST_MAX.communityTopics);
    expect(read.coordinators).toEqual(["A", "B", "C"]);
    expect(read.sections).toEqual({
      purpose: [{ id: "p1", text: "x".repeat(COMMUNITY_ITEM_MAX) }],
    });
  });

  it("drops a cadence it can't schedule, and a time or length it can't use", () => {
    const [none] = readCommunities([
      community({ cadence: { every: "daily", from: "2026-09-03" } }),
    ]);
    expect(none).not.toHaveProperty("cadence");
    const [some] = readCommunities([
      community({ cadence: { every: "monthly", from: "2026-09-03", time: "25:00", minutes: 5 } }),
    ]);
    expect(some.cadence).toEqual({ every: "monthly", from: "2026-09-03" });
  });
});

describe("realCommunities and findTopic", () => {
  const example = { ...PRACTICE_COMMUNITY, id: exampleId("cop") } as PracticeCommunity;
  const second = {
    ...PRACTICE_COMMUNITY,
    id: "cop_2",
    topics: [{ id: "topic_9", title: "Pairing", votes: 0, status: "open", createdAt: LATER }],
  } as PracticeCommunity;

  it("leave example communities out", () => {
    expect(realCommunities([PRACTICE_COMMUNITY, example]).map((c) => c.id)).toEqual(["cop_1"]);
  });

  it("find the community that holds a topic, with the topic", () => {
    const found = findTopic([PRACTICE_COMMUNITY, second], "topic_9");
    expect(found?.community.id).toBe("cop_2");
    expect(found?.topic.title).toBe("Pairing");
    expect(findTopic([PRACTICE_COMMUNITY], "topic_9")).toBeNull();
    expect(findTopic([PRACTICE_COMMUNITY], "")).toBeNull();
    expect(findTopic([{ ...PRACTICE_COMMUNITY, topics: undefined }], "topic_1")).toBeNull();
  });
});
