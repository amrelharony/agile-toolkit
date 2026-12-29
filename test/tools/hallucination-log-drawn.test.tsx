/**
 * What the hallucination log draws beside its words: a plate as damaged as the
 * incident is severe, mended or labelled once it is closed, and a wavy line in
 * the margin of the wrong answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";
import { plateOf } from "@/app/(tools)/hallucination-log/incident-marks";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Hallucination } from "@/lib/stores/workspace-types";

// The charts need a real layout, and draw nothing here.
vi.mock("@/app/(tools)/hallucination-log/charts", () => ({
  SeverityCountsChart: () => null,
  CauseCountsChart: () => null,
}));

const incident = (x: Partial<Hallucination> & { id: string }): Hallucination => ({
  input: "Question",
  actual: "Answer",
  severity: "low",
  loggedAt: "2026-12-01T09:00:00.000Z",
  ...x,
});
const closed = { resolvedAt: "2026-12-05T09:00:00.000Z" };
const show = (hallucinations: Hallucination[]) => {
  useWorkspaceStore.setState({ hallucinations });
  render(<HallucinationLogClient />, { wrapper: TooltipProvider });
};

beforeEach(() => useWorkspaceStore.setState({ hallucinations: [] }));
afterEach(cleanup);

describe("an incident's plate", () => {
  it("is as damaged as the incident is severe, while it is open", () => {
    const plates = (["low", "medium", "high", "critical"] as const).map(
      (severity) => plateOf({ severity }).name
    );
    expect(plates).toEqual(["plate-hairline", "plate-cracked", "plate-broken", "plate-on-fire"]);
    // A severity from elsewhere: the middle of the scale, as its colour was.
    expect(plateOf({ severity: "odd" as "low" }).name).toBe("plate-cracked");
  });

  it("is mended by a fix, and keeps its chip as an accepted limitation", () => {
    expect(plateOf({ severity: "high", ...closed, fixApplied: "New prompt" }).name).toBe(
      "plate-mended"
    );
    expect(
      plateOf({ severity: "high", ...closed, fixApplied: "Accepted limitation: rare" }).name
    ).toBe("plate-labelled");
  });

  it("isn't shown mended when nobody wrote down a fix, or when it was reopened", () => {
    expect(plateOf({ severity: "high", ...closed }).name).toBe("plate-broken-none");
    expect(plateOf({ severity: "high", fixApplied: "New prompt" }).name).toBe("plate-broken");
  });
});

it("one plate and one wavy margin an incident, red only while it is open", () => {
  show([
    incident({ id: "1", input: "First", severity: "critical" }),
    incident({ id: "2", input: "Second", ...closed, fixApplied: "New prompt" }),
  ]);
  const card = (input: string) => screen.getByText(input).closest("li")!;
  const drawn = (input: string) => [
    card(input).querySelector("[data-ink]")!.getAttribute("data-ink"),
    ...Array.from(card(input).querySelectorAll("[data-wave]"), (w) => w.getAttribute("data-wave")),
  ];
  expect(drawn("First")).toEqual(["plate-on-fire", "wrong"]);
  expect(drawn("Second")).toEqual(["plate-mended", "settled"]);
});

it("a count of none keeps its picture unpainted", () => {
  show([incident({ id: "1", severity: "low" })]);
  const art = ["Total", "Open", "Resolved", "Critical open"].map((label) =>
    screen.getByText(label).parentElement!.querySelector("[data-ink]")!.getAttribute("data-ink")
  );
  expect(art).toEqual(["log-notebook", "answer-wobbly", "answer-right-none", "answer-warned-none"]);
});
