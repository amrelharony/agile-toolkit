/**
 * lib/management-kit/credit.ts — the Management 3.0 practice names and
 * their credit lines (a contract module, frozen after the base). The kit,
 * Retro's Celebration Grid and the Team Structure Game read them; a fallback
 * rename (Decision D4) changes only PRACTICE_NAMES.
 */

import { describe, expect, it } from "vitest";
import {
  CELEBRATION_GRID_CREDIT,
  MANAGEMENT30_INDEPENDENT,
  MANAGEMENT30_URL,
  PRACTICE_NAMES,
  practiceCredit,
} from "@/lib/management-kit/credit";

describe("the Management 3.0 credits", () => {
  it("name the four practices the kit shows", () => {
    expect(PRACTICE_NAMES).toEqual({
      delegation: "Delegation Poker",
      motivators: "Moving Motivators",
      merit: "Merit Money",
      grid: "Celebration Grid",
    });
  });

  it("credit a practice in one plain line, linked, with no licence", () => {
    expect(practiceCredit(PRACTICE_NAMES.delegation)).toEqual({
      text: "Delegation Poker is a Management 3.0 practice, © Management 3.0, management30.com.",
      url: "https://management30.com/",
    });
    expect(practiceCredit("Meddlers").text).toBe(
      "Meddlers is a Management 3.0 practice, © Management 3.0, management30.com."
    );
    expect(practiceCredit("Merit Money")).not.toHaveProperty("licence");
    expect(MANAGEMENT30_URL).toBe("https://management30.com/");
  });

  it("credit the Celebration Grid for Retro", () => {
    expect(CELEBRATION_GRID_CREDIT).toEqual(practiceCredit("Celebration Grid"));
  });

  it("say once per page that the kit isn't endorsed", () => {
    expect(MANAGEMENT30_INDEPENDENT).toBe(
      "This kit is independent and not endorsed by Management 3.0. Its cards and words are our own."
    );
  });
});
