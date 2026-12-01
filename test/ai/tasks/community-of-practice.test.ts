// @vitest-environment node
/**
 * The golden tests for the Community of Practice Kit's two tasks:
 * draft_charter (lines for the charter's sections) and suggest_topics (topic
 * ideas). A canned model answer gives the expected data, a bad line is
 * salvaged or dropped, a malformed answer is refused (the page then offers
 * the fallback), the fallback is valid with and without a brief, the input
 * never holds a name or a pulse count, and the largest input fits the
 * request budget in 3-byte text.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  charterDraftFallback,
  charterDraftInputFor,
  communityCharterTask,
  communityTopicsTask,
  topicIdeasFallback,
  topicIdeasInputFor,
} from "@/lib/ai/tasks/community-of-practice";
import {
  COP_EXISTING_MAX,
  COP_IDEAS_MAX,
  communityCharterTask as charterRef,
  communityTopicsTask as topicsRef,
  firstSentence,
} from "@/lib/ai/tasks/community-of-practice.lite";
import {
  communityCharterPrompt,
  communityTopicsPrompt,
} from "@/lib/ai/tasks/community-of-practice.server";
import { CHARTER_DRAFT_FORMAT, CHARTER_FORMAT } from "@/lib/community/charter";
import { STARTER_TOPICS } from "@/lib/community/starters";
import { draftLinesFor } from "@/lib/sectioned/model";
import {
  COMMUNITY_KINDS,
  type CommunitySession,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { buildExample } from "@/app/(tools)/community-of-practice/example";

const AT = "2026-11-20T09:00:00.000Z";
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const three = (n: number) => "界".repeat(n);

describe("community-of-practice.draft_charter", () => {
  const task = communityCharterTask;

  it("is a reasoning task for the owner and visitors alike, with its ref", () => {
    expect(task).toMatchObject({
      id: "community-of-practice.draft_charter",
      toolId: "community-of-practice",
      tier: "full",
      effort: "low",
      maxTokens: 6144,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(charterRef.id).toBe(task.id);
    expect(charterRef.fallback).toBe(task.fallback);
  });

  it("reads a typical model answer, which the page files by section", () => {
    const answer = `Here you go:
\`\`\`json
{"items": [
  {"section": "domain", "text": "Testing that starts early across the product teams"},
  {"section": "why", "text": "The same bugs reach customers twice"},
  {"section": "who", "text": "Testers and developers in any product team"}
]}
\`\`\``;
    const parsed = parseAnswer(answer, task.output);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { lines, dropped } = draftLinesFor(
      CHARTER_DRAFT_FORMAT,
      {},
      parsed.data.items.map((i) => ({ sectionId: i.section, text: i.text }))
    );
    expect(dropped).toBe(0);
    expect(lines.map((l) => l.sectionId)).toEqual(["domain", "why", "who"]);
  });

  it("salvages an over-long line, and the page drops a section the charter doesn't have", () => {
    const parsed = parseAnswer(
      JSON.stringify({
        items: [
          { section: "why", text: "x".repeat(400) },
          { section: "invented", text: "A section nobody asked for" },
        ],
      }),
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.items[0].text).toHaveLength(200);
    const { lines } = draftLinesFor(
      CHARTER_DRAFT_FORMAT,
      {},
      parsed.data.items.map((i) => ({ sectionId: i.section, text: i.text }))
    );
    expect(lines.map((l) => l.sectionId)).toEqual(["why"]);
  });

  it("refuses a malformed answer, so the page answers with the fallback", () => {
    expect(parseAnswer("I can't help with that.", task.output).ok).toBe(false);
    expect(parseAnswer('{"lines": "nope"}', task.output).ok).toBe(false);
  });

  it.each(COMMUNITY_KINDS.flatMap((k) => [[k, "with a brief"] as const, [k, "without"] as const]))(
    "falls back to valid lines for a %s, %s",
    (kind, brief) => {
      const input = task.input.parse({
        name: "Testing guild",
        kind,
        brief: brief === "without" ? "" : "Testers who share what works. More later.",
        existing: [],
      });
      const out = charterDraftFallback(input);
      expect(task.output.safeParse(out).success).toBe(true);
      expect(out.items.map((i) => i.section)).toEqual(CHARTER_FORMAT.sections.map((d) => d.id));
      if (brief === "without") expect(out.items.every((i) => /\[/.test(i.text))).toBe(true);
      else
        expect(out.items[0]).toEqual({ section: "domain", text: "Testers who share what works." });
    }
  );

  it("offers starters only for empty sections, and no sentence when the domain is written", () => {
    const out = charterDraftFallback(
      task.input.parse({
        name: "G",
        kind: "guild",
        brief: "One. Two.",
        existing: [
          { section: "domain", text: "Testing" },
          { section: "why", text: "Because" },
        ],
      })
    );
    expect(out.items.some((i) => i.section === "domain" || i.section === "why")).toBe(false);
    expect(out.items.map((i) => i.section)).toContain("who");
    expect(firstSentence("  One.  Two! ")).toBe("One.");
    expect(firstSentence("")).toBe("");
  });

  it("builds its input with no names: never members, coordinators or topics", () => {
    const { community: c } = buildExample(new Date(AT));
    const input = charterDraftInputFor(c);
    expect(task.input.safeParse(input).success).toBe(true);
    expect(input.name).toBe("Testing guild");
    expect(input.existing[0]).toEqual({
      section: "domain",
      text: "Testing that starts early, across the four product teams",
    });
    const text = JSON.stringify(input);
    for (const name of ["Priya", "Tom Becker", "Sam Okafor", "Contract tests"]) {
      expect(text).not.toContain(name);
    }
    expect(text).not.toMatch(/pulse|responses|counts/);
  });

  it("keeps the first six lines of each section and 40 in all", () => {
    const sections = Object.fromEntries(
      CHARTER_FORMAT.sections.map((d) => [
        d.id,
        Array.from({ length: d.max }, (_, i) => ({
          id: `${d.id}-${i}`,
          text: `${d.id} line ${i}`,
        })),
      ])
    );
    const input = charterDraftInputFor(community({ sections }));
    expect(input.existing.filter((l) => l.section === "practice")).toHaveLength(6);
    expect(input.existing).toHaveLength(COP_EXISTING_MAX);
  });

  it("fits the request budget at its caps in 3-byte text", () => {
    const largest = {
      name: three(200),
      kind: "community" as const,
      brief: three(2000),
      existing: Array.from({ length: COP_EXISTING_MAX }, () => ({
        section: "measures-and-more-words-here-xx",
        text: three(200),
      })),
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds the prompt on the server from the catalog, the data inside the block", () => {
    const system = buildTaskSystem(task, communityCharterPrompt);
    expect(system).toContain("section set to the section id");
    expect(system).toContain("never people's names");
    const user = buildTaskUser(communityCharterPrompt, task.input.parse(task.sample));
    expect(user.startsWith("<user_content>")).toBe(true);
    expect(user).toContain("- domain: What we care about (a list of 1 line).");
    expect(user).toContain("- why: Why it matters now (a list of up to 6 lines).");
    expect(user).toContain("Kind: a guild");
    expect(user).toContain("What the charter holds now:\n(nothing yet)");
  });

  it("caps its input", () => {
    const ok = { name: "G", kind: "guild", brief: "", existing: [] };
    expect(task.input.safeParse(ok).success).toBe(true);
    expect(task.input.safeParse({ ...ok, kind: "club" }).success).toBe(false);
    expect(task.input.safeParse({ ...ok, brief: "x".repeat(2001) }).success).toBe(false);
    expect(
      task.input.safeParse({
        ...ok,
        existing: Array.from({ length: 41 }, () => ({ section: "why", text: "x" })),
      }).success
    ).toBe(false);
  });
});

describe("community-of-practice.suggest_topics", () => {
  const task = communityTopicsTask;

  it("is a quick task with its ref", () => {
    expect(task).toMatchObject({
      id: "community-of-practice.suggest_topics",
      toolId: "community-of-practice",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(topicsRef.id).toBe(task.id);
    expect(topicsRef.fallback).toBe(task.fallback);
  });

  it("reads a typical answer and salvages an over-long title", () => {
    const parsed = parseAnswer(
      JSON.stringify({
        topics: [
          { title: "Mutation testing in practice", why: "Shows whether tests catch real bugs." },
          { title: "y".repeat(300), why: "" },
        ],
      }),
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.topics[0].title).toBe("Mutation testing in practice");
    expect(parsed.data.topics[1].title).toHaveLength(120);
    expect(parseAnswer("no", task.output).ok).toBe(false);
  });

  it("falls back to our starter topics the community doesn't have", () => {
    const input = task.input.parse({
      name: "G",
      kind: "guild",
      domain: "",
      practice: [],
      topics: [STARTER_TOPICS[0].title.toUpperCase()],
      sessions: [STARTER_TOPICS[1].title],
    });
    const out = topicIdeasFallback(input);
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out.topics).toHaveLength(COP_IDEAS_MAX);
    expect(out.topics[0].title).toBe(STARTER_TOPICS[2].title);
    const all = topicIdeasFallback(
      task.input.parse({ ...input, topics: STARTER_TOPICS.map((s) => s.title), sessions: [] })
    );
    expect(all.topics).toEqual([]);
  });

  it("builds its input from titles only: no proposer, host, notes or pulse", () => {
    const { community: c, sessions } = buildExample(new Date(AT));
    const input = topicIdeasInputFor(c, sessions);
    expect(task.input.safeParse(input).success).toBe(true);
    expect(input.domain).toBe("Testing that starts early, across the four product teams");
    expect(input.practice).toHaveLength(3);
    expect(input.sessions[0]).toBe("Problem clinic: the slow end-to-end suite");
    const text = JSON.stringify(input);
    for (const name of ["Sam Okafor", "Jonas Weber", "Tom Becker", "Lena Ortiz", "Pairs from"]) {
      expect(text).not.toContain(name);
    }
  });

  it("sends the 40 newest topics and the 12 newest sessions", () => {
    const topics = Array.from({ length: 50 }, (_, i) => ({
      id: `t${i}`,
      title: `Topic ${i}`,
      votes: 0,
      status: "open" as const,
      createdAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
    }));
    const sessions: CommunitySession[] = Array.from({ length: 15 }, (_, i) => ({
      id: `s${i}`,
      communityId: "cop_1",
      date: `2026-02-${String(i + 1).padStart(2, "0")}`,
      title: `Session ${i}`,
      format: "talk",
      createdAt: AT,
      updatedAt: AT,
    }));
    const input = topicIdeasInputFor(community({ topics }), sessions);
    expect(input.topics).toHaveLength(40);
    expect(input.topics[0]).toBe("Topic 49");
    expect(input.sessions).toHaveLength(12);
    expect(input.sessions[0]).toBe("Session 14");
  });

  it("fits the request budget at its caps in 3-byte text", () => {
    const largest = {
      name: three(200),
      kind: "chapter" as const,
      domain: three(300),
      practice: Array.from({ length: 10 }, () => three(300)),
      topics: Array.from({ length: 40 }, () => three(200)),
      sessions: Array.from({ length: 12 }, () => three(200)),
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds the prompt on the server, the data inside the block", () => {
    const system = buildTaskSystem(task, communityTopicsPrompt);
    expect(system).toContain("never names of people");
    const user = buildTaskUser(communityTopicsPrompt, task.input.parse(task.sample));
    expect(user.startsWith("<user_content>")).toBe(true);
    expect(user).toContain("Topics it already has:\n- Contract tests");
    expect(user).toContain("Recent sessions:\n- Pairing on flaky tests");
  });
});
