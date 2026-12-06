// @vitest-environment node
/**
 * The golden tests for Team Types' two tasks.
 *
 * team-topologies.review: a canned answer maps back onto the map's teams;
 * notes for unknown refs are dropped and over-long text is cut; a malformed
 * answer is refused, so the fallback stands in (the map's own rules as
 * notes, valid, at most ten); the largest input in 3-byte text fits the
 * body; an input built from teams with planted names, notes and contact
 * lines holds none of them; the prompt keeps the data in its block.
 *
 * team-topologies.load: the engine's summary shape, with a fallback that
 * reads a higher score as more load (focus on the heaviest dimensions).
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { ASSESSMENT_SUMMARY_TASK } from "@/lib/assessments/summary-schema";
import { instrument as LOAD } from "@/lib/assessments/instruments/team-load";
import { assessmentSummaryInputFor } from "@/lib/assessments/summary";
import { scoreRound } from "@/lib/assessments/score";
import {
  LOAD_SUMMARY_SAMPLE,
  TEAM_REVIEW_MAX,
  teamTopologiesLoadTask,
  teamTopologiesReviewTask,
  type TeamReviewInput,
} from "@/lib/ai/tasks/team-topologies";
import {
  reviewInputFor,
  reviewSuggestions,
  teamTopologiesLoadTask as loadRef,
  teamTopologiesReviewTask as reviewRef,
} from "@/lib/ai/tasks/team-topologies.lite";
import {
  teamTopologiesLoadPrompt,
  teamTopologiesReviewPrompt,
} from "@/lib/ai/tasks/team-topologies.server";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { link, loadRound, team } from "../../team-topologies/fixtures";

const review = teamTopologiesReviewTask;
const sample = review.sample as TeamReviewInput;
const three = (n: number) => "€".repeat(n);

describe("team-topologies.review", () => {
  it("is a full-model task with its ref's fallback, for everyone", () => {
    expect(review).toMatchObject({
      id: "team-topologies.review",
      toolId: "team-topologies",
      tier: "full",
      effort: "low",
      maxTokens: 4096,
    });
    expect(review.ownerOnly).toBeUndefined();
    expect(reviewRef.fallback).toBe(review.fallback);
  });

  it("maps a canned answer back onto the map's teams", () => {
    const answer = `Here you go:
\`\`\`json
{"notes": [
  {"team": "t2", "text": "Payments owns two complex areas and reads Too much: move Disputes elsewhere.", "kind": "load"},
  {"team": "t4", "text": "Agree when Enablement stops helping Checkout.", "kind": "interaction"}
]}
\`\`\``;
    const parsed = parseAnswer(answer, review.output);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const refs = { t1: "id-checkout", t2: "id-payments", t3: "id-platform", t4: "id-enable" };
    const items = reviewSuggestions(parsed.data, refs, new Set(Object.values(refs)));
    expect(items.map((i) => [i.teamId, i.kind])).toEqual([
      ["id-payments", "load"],
      ["id-enable", "interaction"],
    ]);
  });

  it("drops notes for refs it didn't send, cuts over-long text and keeps a note once", () => {
    const long = "x".repeat(400);
    const parsed = parseAnswer(
      JSON.stringify({
        notes: [
          { team: "t9", text: "Not a team we sent.", kind: "other" },
          { team: "t1", text: long, kind: "size" },
          { team: "t1", text: "Same note", kind: "other" },
          { team: "t1", text: "same NOTE", kind: "other" },
        ],
      }),
      review.output
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(review.output.safeParse(parsed.data).success).toBe(true);
    const items = reviewSuggestions(parsed.data, { t1: "a" }, new Set(["a"]));
    expect(items.map((i) => i.text.length)).toEqual([TEAM_REVIEW_MAX.noteText, 9]);
  });

  it("leaves out a note the team already keeps, ignoring case, but not another team's", () => {
    const out = {
      notes: [
        { team: "t1", text: "Agree when it should end.", kind: "interaction" as const },
        { team: "t2", text: "Agree when it should end.", kind: "interaction" as const },
        { team: "t1", text: "Something new", kind: "other" as const },
      ],
    };
    const kept = new Map([["a", [{ text: "agree WHEN it should end." }]]]);
    const items = reviewSuggestions(out, { t1: "a", t2: "b" }, new Set(["a", "b"]), kept);
    expect(items.map((i) => [i.teamId, i.text])).toEqual([
      ["b", "Agree when it should end."],
      ["a", "Something new"],
    ]);
  });

  it("refuses a malformed answer, so the fallback stands in, valid and at most ten notes", () => {
    expect(parseAnswer('{"notes": "none"}', review.output).ok).toBe(false);
    const out = review.fallback(review.input.parse(sample));
    expect(review.output.safeParse(out).success).toBe(true);
    expect(out.notes.length).toBeLessThanOrEqual(TEAM_REVIEW_MAX.notes);
    const texts = out.notes.map((n) => `${n.team} ${n.text}`);
    expect(texts).toContain(
      "t2 Payments owns 2 complex areas. More than one complex area, or more than three complicated ones, is a lot for one team."
    );
    expect(texts).toContain("t2 Payments's latest load check reads Too much (3.8 of 5).");
    expect(texts).toContain(
      "t4 Engineering Enablement is facilitating Checkout with no end day. Agree when it should end."
    );
  });

  it("throws on an input the schema refuses, rather than answer it", () => {
    expect(() => review.fallback({ teams: [], links: [] })).toThrow("Add a team first.");
    expect(() =>
      review.fallback({
        teams: [{ ref: "t1", name: "A", areas: [] }],
        links: [{ from: "t1", to: "t7", mode: "facilitating", status: "active" }],
      })
    ).toThrow();
  });

  it("fits the body at its caps in 3-byte text", () => {
    const big: TeamReviewInput = {
      teams: Array.from({ length: TEAM_REVIEW_MAX.teams }, (_, i) => ({
        ref: `t${i + 1}`,
        name: three(TEAM_REVIEW_MAX.name),
        type: "complicated-subsystem" as const,
        purpose: three(TEAM_REVIEW_MAX.purpose),
        size: 99,
        areas: Array.from({ length: TEAM_REVIEW_MAX.areas }, () => ({
          name: three(TEAM_REVIEW_MAX.area),
          complexity: "complicated" as const,
        })),
        load: {
          overall: 4.88,
          date: "2026-11-30",
          band: three(TEAM_REVIEW_MAX.band),
          high: Array.from({ length: TEAM_REVIEW_MAX.high }, () =>
            "x".repeat(TEAM_REVIEW_MAX.dimension)
          ),
        },
      })),
      links: Array.from({ length: TEAM_REVIEW_MAX.links }, (_, i) => ({
        from: `t${(i % 20) + 1}`,
        to: `t${((i + 1) % 20) + 1}`,
        mode: "x-as-a-service" as const,
        status: "planned" as const,
        until: "2026-12-31",
        overdue: true,
      })),
    };
    expect(review.input.safeParse(big).success).toBe(true);
    expect(jsonBytes({ task: review.id, input: big })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds its input from the map alone: no members, notes, contact lines or offers", () => {
    const planted = {
      members: ["Priya Planted", "Omar Planted"],
      contact: "planted-contact",
      offers: "planted-offer",
      watch: [
        { id: "w", text: "planted-note", addedAt: "2026-11-01T00:00:00.000Z", from: "ai" as const },
      ],
    };
    const teams = [
      team("a", "Checkout", { type: "stream-aligned", ...planted }),
      team("b", "Cloud", { type: "platform", ...planted }),
    ];
    const req = reviewInputFor(
      {
        teams,
        links: [link("l", "b", "a", { note: "planted-link-note", purpose: "planted-purpose" })],
      },
      [loadRound("r", "a", { round: { name: "planted-round-name", note: "planted-round-note" } })],
      LOAD,
      "2026-12-01"
    );
    expect(review.input.safeParse(req.input).success).toBe(true);
    expect(JSON.stringify(req.input)).not.toMatch(/Planted|planted/);
  });

  it("puts the map in the user block and names the dimensions by their labels", () => {
    const system = buildTaskSystem(review, teamTopologiesReviewPrompt);
    expect(system).toContain("JSON");
    const user = buildTaskUser(teamTopologiesReviewPrompt, review.input.parse(sample));
    expect(user.startsWith("<user_content>\n")).toBe(true);
    expect(user).toContain("t2: Payments");
    expect(user).toContain("heaviest in What we own, Focus, Waiting on others");
    expect(user).toContain(
      "t4 (Engineering Enablement) → t1 (Checkout): facilitating, active, no end day"
    );
  });
});

describe("team-topologies.load", () => {
  it("is the engine's summary task, with its ref's fallback", () => {
    expect(teamTopologiesLoadTask).toMatchObject({
      id: "team-topologies.load",
      toolId: "team-topologies",
      ...ASSESSMENT_SUMMARY_TASK,
    });
    expect(loadRef.fallback).toBe(teamTopologiesLoadTask.fallback);
    expect(teamTopologiesLoadTask.input.safeParse(LOAD_SUMMARY_SAMPLE).success).toBe(true);
  });

  it("reads a higher score as more load: the heaviest dimensions are the focus", () => {
    const out = teamTopologiesLoadTask.fallback(LOAD_SUMMARY_SAMPLE);
    expect(teamTopologiesLoadTask.output.safeParse(out).success).toBe(true);
    expect(out.summary).toMatch(
      /^The heaviest load is in What we own at 3.75 of 5 \(Too much\); the lightest is in Friction at 2.17 of 5 \(Manageable\)\./
    );
    expect(out.summary).toContain("so more load");
    expect(out.focus.map((f) => f.dimensionId)).toEqual(["scope", "focus", "waiting"]);
    expect(out.focus[0]).toMatchObject({ toolId: "reteaming" });
    expect(out.questions[0]).toBe("What would take some of the load off What we own next sprint?");
  });

  it("answers a real round's input, and throws on one where nothing scores", () => {
    const round = loadRound("r", "a", { answers: { scope: 4, waiting: 3, focus: 2, friction: 2 } });
    const input = assessmentSummaryInputFor(LOAD, scoreRound(LOAD, round), { audience: "team" });
    expect(teamTopologiesLoadTask.input.safeParse(input).success).toBe(true);
    expect(teamTopologiesLoadTask.fallback(input).focus[0].dimensionId).toBe("scope");
    const thin = loadRound("t", "a", { people: 3, round: { counts: {} } });
    const nothing = assessmentSummaryInputFor(LOAD, scoreRound(LOAD, thin), { audience: "team" });
    expect(() => teamTopologiesLoadTask.fallback(nothing)).toThrow(
      "Nothing in this round has enough answers to read."
    );
  });

  it("tells the model a higher score means more load", () => {
    const system = buildTaskSystem(teamTopologiesLoadTask, teamTopologiesLoadPrompt);
    expect(system).toContain("a higher score means more load");
    const user = buildTaskUser(teamTopologiesLoadPrompt, LOAD_SUMMARY_SAMPLE);
    expect(user).toContain("Check: Team load check");
    expect(user).toContain("A higher answer means more load.");
  });
});
