// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateKnowEachOtherPrompts } from "@/lib/ai-prompts/know-each-other";
import { MANUAL_PROMPTS, MAP_BRANCHES } from "@/lib/know-each-other/prompts";
import { buildExample } from "@/app/(tools)/know-each-other/example";

/**
 * Know Each Other's copyable prompts (lib/ai-prompts/know-each-other): the
 * team's size and the prompt lists as data inside <user_content>, and never
 * a name or anything anyone wrote: no answer, map item, fact or word.
 */

describe("generateKnowEachOtherPrompts", () => {
  const prompts = generateKnowEachOtherPrompts({
    teamSize: 5,
    people: 4,
    manual: MANUAL_PROMPTS,
    map: MAP_BRANCHES,
  });

  it("plans a session and reviews the prompts, the lists wrapped as data", () => {
    expect(prompts.map((p) => p.id)).toEqual([
      "know-each-other-session",
      "know-each-other-review-prompts",
    ]);
    for (const p of prompts) {
      expect(p.prompt).toContain("<user_content>");
      expect(p.prompt).toContain("Team size: 5");
      expect(p.prompt).toContain("- How I like feedback: Written or spoken");
      expect(p.prompt).toContain("- What I do for fun: What do you do when work is done?");
    }
  });

  it("holds no name and nothing anyone wrote", () => {
    const people = buildExample(new Date("2026-11-20T09:00:00.000Z"));
    const written = people.flatMap((p) => [
      p.name,
      ...Object.values(p.manual?.answers ?? {}).flatMap((items) => items.map((i) => i.text)),
      ...Object.values(p.map?.items ?? {}).flatMap((items) => items.map((i) => i.text)),
      ...(p.facts ?? []).map((f) => f.text),
    ]);
    for (const p of prompts) for (const text of written) expect(p.prompt).not.toContain(text);
  });

  it("says when a list is empty", () => {
    const [first] = generateKnowEachOtherPrompts({ teamSize: 0, people: 0, manual: [], map: [] });
    expect(first.prompt).toContain("User manual prompts (label: question):\n(none)");
  });
});
