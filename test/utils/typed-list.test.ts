/**
 * Every box that takes a list on one line splits it on the Arabic comma (،)
 * as on the Latin one, and on the Arabic semicolon (؛) where ; works:
 * lib/utils/typed-list.
 */

import { describe, expect, it } from "vitest";
import { splitTeamNames } from "@/app/(tools)/flow-games/start-form";
import { parseVoteOptions } from "@/app/(tools)/canvas/lib/vote-stats";
import { personFromText } from "@/app/(tools)/kickoff/section";
import { emptyFields, validatePersona } from "@/app/(tools)/persona-library/form";
import { parseCustomDeck, customDeckError } from "@/app/(tools)/planning-poker/lobby";
import { parseVelocities, validateVelocities } from "@/app/(tools)/release-planner/velocity-source";
import { parseTags as interviewTags } from "@/app/(tools)/user-interviews/form";
import { generateReleasePlannerPrompts } from "@/lib/ai-prompts/release-planner";
import { parseAsyncDeck } from "@/lib/estimation/async-pack";
import { validatePennySettings } from "@/lib/flow-games/penny";
import { parseTags as notebookTags } from "@/lib/notebook/model";
import { normalizeTags, tagsProblem } from "@/lib/nps/score";
import { tagsFromText } from "@/lib/personas/model";
import { parseNames as pickerNames } from "@/lib/picker/people";
import { tagsFrom } from "@/lib/quiz-tool/form";
import { bucketsFor, splitLabels } from "@/lib/relative-sizing/model";
import { parseWeeklyCounts } from "@/lib/sprints/throughput-forecast";
import { parseNames as mixerNames } from "@/lib/team-mixer/ops";
import { latinCommas } from "@/lib/utils/typed-list";

const WORDS = ["مالية", "تقارير", "عمليات"];
const TYPED = "مالية، تقارير، عمليات";

describe("words", () => {
  const boxes: Record<string, (text: string) => string[]> = {
    "Persona Library's tags": (text) => {
      const v = validatePersona({
        ...emptyFields("primary"),
        name: "Mona",
        role: "Buyer",
        tags: text,
      });
      return v.ok ? v.values.tags : [];
    },
    "a persona's tags": tagsFromText,
    "User Interviews' tags": interviewTags,
    "the notebook's tags": notebookTags,
    "a quiz question's topics": tagsFrom,
    "NPS and CSAT's themes": normalizeTags,
    "Picker's names": (text) => pickerNames(text).names,
    "Team Mixer's names": mixerNames,
    "Debt Dice's team names": splitTeamNames,
  };
  it.each(Object.entries(boxes))("%s", (_box, split) => {
    expect(split(TYPED)).toEqual(WORDS);
    expect(split(WORDS.join(", "))).toEqual(WORDS);
  });

  it("judges NPS themes one by one", () => {
    expect(tagsProblem(Array(8).fill("كلمة أطول قليلا").join("، "))).toBeNull();
  });

  it("the semicolon too, where ; works", () => {
    expect(mixerNames("أحمد؛ منى؛ علي")).toEqual(["أحمد", "منى", "علي"]);
    expect(splitLabels("S؛ M؛ L")).toEqual(["S", "M", "L"]);
    expect(latinCommas("أ، ب؛ ج")).toBe("أ, ب; ج");
  });

  it("a person and their role in Kickoff", () => {
    expect(personFromText("منى، مديرة المنتج")).toMatchObject({
      owner: "منى",
      text: "مديرة المنتج",
    });
  });
});

describe("numbers and sizes", () => {
  it("a deck, and a vote's options", () => {
    for (const parse of [parseCustomDeck, parseAsyncDeck, parseVoteOptions]) {
      expect(parse("1، 2، 4، 8")).toEqual(["1", "2", "4", "8"]);
    }
    expect(customDeckError(parseCustomDeck("1، 2، 4، 8"))).toBeNull();
  });

  it("Relative Sizing's own buckets keep their points", () => {
    expect(bucketsFor("custom", splitLabels("1، 2، 4، 8")).map((b) => [b.label, b.points])).toEqual(
      [
        ["1", 1],
        ["2", 2],
        ["4", 4],
        ["8", 8],
      ]
    );
  });

  it("Release Planner's velocities and weekly counts, on the page and in its prompts", () => {
    expect(validateVelocities("18، 22، 19").ok).toBe(true);
    expect(parseVelocities("18، 22، 19")).toEqual([18, 22, 19]);
    expect(parseWeeklyCounts("3، 5، 0")).toEqual({ values: [3, 5, 0], invalid: [] });
    const prompts = generateReleasePlannerPrompts({
      config: {
        backlogSize: 100,
        velocityInput: "18، 22، 19",
        scopeChangePct: 0,
        sprintLengthDays: 14,
        startDate: "2026-10-01",
      },
      results: null,
    });
    expect(JSON.stringify(prompts)).toContain("18, 22, 19 pts/sprint");
  });

  it("the Penny Game's batch sizes", () => {
    const v = validatePennySettings({ coins: "20", batches: "20، 5، 1", flipSeconds: ["1"] });
    expect(v.ok && v.values.batches).toEqual([20, 5, 1]);
  });
});
