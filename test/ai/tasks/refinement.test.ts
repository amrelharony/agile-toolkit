// @vitest-environment node
/**
 * The golden test for refinement.suggest_teams: a canned model answer gives
 * the expected picks, a bad answer is salvaged or refused (the page then
 * offers the fallback), the page maps refs and team names back and drops
 * what it doesn't know, the fallback answers from shared words and refuses
 * input its schema refuses, and the largest input fits the route's body
 * budget in 3-byte text, with no owner, note or acceptance criteria in it.
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  SUGGEST_TEAMS_AI as CAP,
  refinementSuggestTeamsTask,
  suggestTeamsFallback,
} from "@/lib/ai/tasks/refinement";
import { refinementSuggestTeamsPrompt } from "@/lib/ai/tasks/refinement.server";
import {
  refinementSuggestTeamsTask as ref,
  suggestTeamsInput,
  teamSuggestions,
} from "@/lib/ai/tasks/refinement.lite";
import type { OrgTeam } from "@/lib/stores/workspace-types";

const task = refinementSuggestTeamsTask;

describe("refinement.suggest_teams", () => {
  it("is a small list task for the owner and visitors alike", () => {
    expect(task).toMatchObject({
      id: "refinement.suggest_teams",
      toolId: "refinement",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.fallback).toBe(task.fallback);
  });

  it("reads a typical model answer", () => {
    const answer = `Here you go:
\`\`\`json
{"picks": [
  {"story": "s1", "team": "Payments", "why": "Refunds are the payments team's."},
  {"story": "s3", "team": "Mobile app", "also": ["Data"]}
]}
\`\`\``;
    const parsed = parseAnswer(answer, task.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.picks).toEqual([
        { story: "s1", team: "Payments", why: "Refunds are the payments team's." },
        { story: "s3", team: "Mobile app", also: ["Data"] },
      ]);
    }
  });

  it("salvages a crowded answer and refuses one that isn't JSON", () => {
    const many = JSON.stringify({
      picks: [
        { story: "s1", team: "Payments", why: "w".repeat(400) },
        { story: "not-a-ref", team: "Payments" },
        ...Array.from({ length: 40 }, (_, i) => ({ story: `s${(i % 30) + 1}`, team: "Data" })),
      ],
    });
    const parsed = parseAnswer(many, task.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.picks.length).toBeLessThanOrEqual(CAP.stories);
      expect(parsed.data.picks.every((p) => /^s\d{1,2}$/.test(p.story))).toBe(true);
      expect((parsed.data.picks[0].why ?? "").length).toBeLessThanOrEqual(CAP.why);
    }
    expect(parseAnswer("Sorry, I can't.", task.output).ok).toBe(false);
  });

  it("maps refs and teams back, dropping a story or team the page doesn't know", () => {
    const refs = { s1: "story_a", s2: "story_b" };
    const out = teamSuggestions(
      {
        picks: [
          { story: "s1", team: "payments", also: ["DATA", "Payments", "Nowhere", "Mobile app"] },
          { story: "s1", team: "Data" },
          { story: "s2", team: "Marketing" },
          { story: "s9", team: "Data" },
          { story: "constructor", team: "Data" },
        ],
      },
      refs,
      ["Payments", "Data", "Mobile app"]
    );
    expect(out).toEqual([{ storyId: "story_a", team: "Payments", also: ["Data", "Mobile app"] }]);
  });

  it("falls back to shared words, the first team on a tie, and no pick without one", () => {
    const out = suggestTeamsFallback({
      teams: [
        { name: "Payments", areas: ["Refunds"] },
        { name: "Mobile app" },
        { name: "Refunds desk" },
      ],
      stories: [
        { ref: "s1", title: "Refund a card payment", tags: ["refunds"] },
        { ref: "s2", title: "Dark mode for the app" },
        { ref: "s3", title: "Something else entirely" },
      ],
    });
    expect(task.output.safeParse(out).success).toBe(true);
    // s1 shares "payment" and "refund" with Payments, only "refund" with Refunds desk.
    expect(out.picks).toEqual([
      { story: "s1", team: "Payments", why: "Words it shares with Payments: refund, payment." },
      { story: "s2", team: "Mobile app", why: "Words it shares with Mobile app: app." },
    ]);
    const tie = suggestTeamsFallback({
      teams: [{ name: "Alpha refunds" }, { name: "Beta refunds" }],
      stories: [{ ref: "s1", title: "Refunds" }],
    });
    expect(tie.picks[0].team).toBe("Alpha refunds");
  });

  it("keeps the fallback inside the output's caps, and throws on input its schema refuses", () => {
    // A team name at its cap and three shared words at the word cap: the reason is cut to fit.
    const words = ["k", "m", "p"].map((c) => c.repeat(30)).join(" ");
    const long = suggestTeamsFallback({
      teams: [{ name: "n".repeat(CAP.team), purpose: words }, { name: "Other" }],
      stories: [{ ref: "s1", title: words }],
    });
    expect(long.picks).toHaveLength(1);
    expect(long.picks[0].why).toHaveLength(CAP.why);
    expect(task.output.safeParse(long).success).toBe(true);
    for (const bad of [
      { teams: [{ name: "Only" }], stories: [{ ref: "s1", title: "A" }] },
      { teams: [{ name: "A" }, { name: "B" }], stories: [] },
      { teams: [{ name: "A" }, { name: "B" }], stories: [{ ref: "story-1", title: "A" }] },
      { teams: [{ name: " " }, { name: "B" }], stories: [{ ref: "s1", title: "A" }] },
    ]) {
      expect(task.input.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
      expect(() => suggestTeamsFallback(bad), JSON.stringify(bad)).toThrow();
    }
  });

  it("builds the input from the session's teams and the team map, and never sends owners, notes or acceptance criteria", () => {
    const org = [
      {
        id: "orgteam_1",
        name: "Payments",
        type: "stream-aligned",
        purpose: "Card payments.",
        areas: [{ id: "a1", name: "Refunds" }],
        createdAt: "",
        updatedAt: "",
      },
    ] as unknown as OrgTeam[];
    const stories = [
      {
        id: "story_a",
        title: "Refund a card payment",
        tags: ["refunds", "", "cards", "app", "extra"],
        owner: "Ana",
        notes: "Secret notes",
        acceptanceCriteria: "Given a refund",
      },
      { id: "story_b", title: "   " },
    ];
    const { input, refs } = suggestTeamsInput(["Payments", "Data"], org, stories);
    expect(input).toEqual({
      teams: [
        { name: "Payments", purpose: "Card payments.", areas: ["Refunds"] },
        { name: "Data" },
      ],
      stories: [{ ref: "s1", title: "Refund a card payment", tags: ["refunds", "cards", "app"] }],
    });
    expect(refs).toEqual({ s1: "story_a" });
    const text = JSON.stringify(input);
    for (const kept of ["Ana", "Secret", "Given a refund"]) expect(text).not.toContain(kept);
    expect(task.input.safeParse(input).success).toBe(true);
  });

  it("never sends an example team's purpose or areas, even under a session team's name", () => {
    // Team Types' example writes its teams straight onto the team map.
    const example = {
      id: "example-team-payments",
      name: "Payments",
      type: "stream-aligned",
      purpose: "Takes card payments, and handles refunds and disputes.",
      areas: [
        { id: "a1", name: "Card payments" },
        { id: "a2", name: "Disputes" },
      ],
      createdAt: "",
      updatedAt: "",
    } as unknown as OrgTeam;
    const stories = [{ id: "story_a", title: "Refund a card payment" }];
    const { input } = suggestTeamsInput(["Payments", "Data"], [example], stories);
    expect(input.teams).toEqual([{ name: "Payments" }, { name: "Data" }]);
    expect(JSON.stringify(input)).not.toMatch(/disputes|Card payments/i);
    // The team's own row beside it still lends its profile.
    const own = {
      ...example,
      id: "orgteam_payments",
      purpose: "Refunds.",
      areas: [{ id: "a3", name: "Refunds" }],
    } as unknown as OrgTeam;
    expect(suggestTeamsInput(["Payments", "Data"], [example, own], stories).input.teams).toEqual([
      { name: "Payments", purpose: "Refunds.", areas: ["Refunds"] },
      { name: "Data" },
    ]);
  });

  it("sends at most 30 stories, the first ones", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `story_${i}`, title: `Story ${i}` }));
    const { input, refs } = suggestTeamsInput(["A", "B"], [], many);
    expect(input.stories).toHaveLength(CAP.stories);
    expect(refs.s30).toBe("story_29");
  });

  it("builds the prompt on the server, the data inside the block", () => {
    const system = buildTaskSystem(task, refinementSuggestTeamsPrompt);
    expect(system).toContain("likely team");
    const user = buildTaskUser(refinementSuggestTeamsPrompt, task.input.parse(task.sample));
    expect(user.startsWith("<user_content>")).toBe(true);
    expect(user).toContain(
      "- Payments: Card payments, refunds and payouts. (areas: Card checkout, Refunds)"
    );
    expect(user).toContain("- s1: Refund a card payment from the app [tags: refunds]");
  });

  it("caps its input, and its largest input fits the body budget in 3-byte text", () => {
    expect(
      task.input.safeParse({
        teams: Array.from({ length: CAP.teams + 1 }, (_, i) => ({ name: `T${i}` })),
        stories: [{ ref: "s1", title: "A" }],
      }).success
    ).toBe(false);
    expect(
      task.input.safeParse({
        teams: [{ name: "A" }, { name: "B" }],
        stories: [{ ref: "s1", title: "x".repeat(CAP.title + 1) }],
      }).success
    ).toBe(false);
    const wide = "界";
    const largest = task.input.parse({
      teams: Array.from({ length: CAP.teams }, () => ({
        name: wide.repeat(CAP.team),
        purpose: wide.repeat(CAP.purpose),
        areas: Array.from({ length: CAP.areas }, () => wide.repeat(CAP.area)),
      })),
      stories: Array.from({ length: CAP.stories }, (_, i) => ({
        ref: `s${i + 1}`,
        title: wide.repeat(CAP.title),
        tags: Array.from({ length: CAP.tags }, () => wide.repeat(CAP.tag)),
      })),
    });
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });
});
