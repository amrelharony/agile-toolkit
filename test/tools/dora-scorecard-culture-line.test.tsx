import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { CultureLine, hasDoraRounds } from "@/app/(tools)/dora-scorecard/culture-line";
import { doraLines } from "@/lib/team-assessments/dora-lines";
import { exampleId } from "@/lib/utils/example-id";
import { check, conflictView, every, teamRound } from "../team-assessments/fixtures";

/**
 * Team Assessments' culture and AI line on the DORA Scorecard (the tools
 * plan's P3.1b): the guard reads the rows by their fields alone (a
 * malformed array, an example, another check, a coach's own view and
 * another tool's row all fail it); the lines name the newest real Culture
 * check's lean and AI capabilities' lowest area, each linking to its round;
 * with none, nothing renders, so the scorecard is as it was.
 */

let westrum: AssessmentInstrument;
let ai: AssessmentInstrument;
beforeAll(async () => {
  westrum = await check("westrum");
  ai = await check("ai-capabilities");
  await import("@/lib/team-assessments/dora-lines");
});

const culture = (o: Partial<AssessmentRound> = {}) =>
  teamRound(westrum, every(westrum, 4.5), {
    id: "asmt_culture",
    date: "2026-11-03",
    ...o,
  });
const aiRound = (o: Partial<AssessmentRound> = {}) =>
  teamRound(
    ai,
    { stance: 4, data: 3, internal: 3.5, versions: 4, batches: 2.5, users: 4, platform: 3 },
    { id: "asmt_ai", date: "2026-10-20", ...o }
  );

beforeEach(() => {
  useWorkspaceStore.setState({ assessmentRounds: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("hasDoraRounds", () => {
  it("passes only a real team round of the Culture check or AI capabilities", () => {
    expect(hasDoraRounds(undefined)).toBe(false);
    expect(hasDoraRounds("rounds")).toBe(false);
    expect(hasDoraRounds([null, 7, "x", { id: 1 }])).toBe(false);
    expect(hasDoraRounds([culture({ id: exampleId("c") })])).toBe(false);
    expect(hasDoraRounds([{ ...culture(), toolId: "team-topologies" }])).toBe(false);
    expect(hasDoraRounds([{ ...culture(), instrumentId: "five-layers" }])).toBe(false);
    expect(hasDoraRounds([{ ...culture(), audience: "stakeholders" }])).toBe(false);
    expect(hasDoraRounds([{ ...culture(), source: "self" }])).toBe(false);
    expect(hasDoraRounds([culture()])).toBe(true);
    expect(hasDoraRounds([aiRound()])).toBe(true);
  });
});

describe("doraLines", () => {
  it("names the culture's lean and AI capabilities' lowest area, newest real round of each", async () => {
    const older = culture({ id: "asmt_old", date: "2026-08-01", counts: culture().counts });
    expect(
      await doraLines([
        older,
        culture(),
        aiRound(),
        culture({ id: exampleId("x"), date: "2026-11-20" }),
      ])
    ).toEqual([
      {
        roundId: "asmt_culture",
        text: "Culture (Team Assessments, 3 Nov 2026): leans rule-oriented, 4.5 of 7.",
      },
      {
        roundId: "asmt_ai",
        text: "AI capabilities (20 Oct 2026): start with Small batches, 2.5 of 5.",
      },
    ]);
  });

  it("gives nothing when the reader drops every row", async () => {
    // Fewer people than the Culture check's floor of 5: the reader drops it.
    const thin = teamRound(westrum, every(westrum, 4), { id: "asmt_thin", minN: 3 }, 4);
    expect(await doraLines([thin])).toEqual([]);
    expect(await doraLines(undefined)).toEqual([]);
  });
});

describe("CultureLine", () => {
  it("renders nothing without a real round, for a malformed list, an example or a coach's own view", async () => {
    const conflict = await check("conflict-level");
    for (const rows of [
      [],
      [
        { id: "x" },
        { toolId: "team-assessments", instrumentId: "westrum" },
      ] as unknown as AssessmentRound[],
      [culture({ id: exampleId("c") })],
      [conflictView(conflict, {})],
    ]) {
      useWorkspaceStore.setState({ assessmentRounds: rows });
      const { container, unmount } = render(<CultureLine />);
      await Promise.resolve();
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("shows each line linking to its round", async () => {
    useWorkspaceStore.setState({ assessmentRounds: [culture(), aiRound()] });
    render(<CultureLine />);
    const link = await screen.findByRole("link", {
      name: "Culture (Team Assessments, 3 Nov 2026): leans rule-oriented, 4.5 of 7.",
    });
    expect(link).toHaveAttribute("href", "/team-assessments?round=asmt_culture");
    expect(
      screen.getByRole("link", {
        name: "AI capabilities (20 Oct 2026): start with Small batches, 2.5 of 5.",
      })
    ).toHaveAttribute("href", "/team-assessments?round=asmt_ai");
    expect(screen.getByText("Culture and AI capabilities")).toBeInTheDocument();
  });

  it("renders nothing when the only round's reading drops it", async () => {
    const thin = teamRound(westrum, every(westrum, 4), { id: "asmt_thin", minN: 3 }, 4);
    useWorkspaceStore.setState({ assessmentRounds: [thin] });
    const { container } = render(<CultureLine />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
