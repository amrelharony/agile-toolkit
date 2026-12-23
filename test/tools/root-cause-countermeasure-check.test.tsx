import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { RootCauseAnalysis } from "@/lib/stores/workspace-types";

/**
 * Audit V3 T128: any countermeasure could go to Retro Actions, a vague
 * "Fix it" too. Sending stays open, but a countermeasure with no Check line
 * (how the team will know it worked) gets a nudge beside Send.
 */

vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/root-cause",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { Outcome } from "@/app/(tools)/root-cause/outcome";
import { hasCountermeasureCheck } from "@/lib/root-cause/model";

const NUDGE =
  "It becomes an action on the current retro, for someone to own. It has no check yet: add how the team will know it worked, on a line starting “Check:”.";

const analysis = (countermeasure: string): RootCauseAnalysis => ({
  id: "rca_1",
  title: "Release rolled back",
  problem: "The release was rolled back.",
  method: "five-whys",
  whys: [],
  causes: [],
  rootCause: "No owner for staging data.",
  countermeasure,
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
});

const outcome = (countermeasure: string) =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <Outcome
          analysis={analysis(countermeasure)}
          postMortems={[]}
          onRootCause={() => {}}
          onCountermeasure={() => {}}
          onSend={() => {}}
          onLinkPostMortem={() => {}}
        />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

describe("Root Cause: a countermeasure with no check", () => {
  it("reads the Check line", () => {
    expect(hasCountermeasureCheck("Fix it")).toBe(false);
    expect(hasCountermeasureCheck("Fix it\nCheck:")).toBe(false);
    expect(hasCountermeasureCheck("Name an owner.\ncheck: no rollback in three releases")).toBe(
      true
    );
  });

  it("nudges before sending a countermeasure with no check, and still sends", () => {
    const { unmount } = outcome("Fix it");
    expect(screen.getByText(NUDGE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send to Retro Actions/ })).toBeEnabled();
    unmount();
    outcome("Name an owner for staging data.\nCheck: no rollback in three releases.");
    expect(
      screen.getByText("It becomes an action on the current retro, for someone to own.")
    ).toBeInTheDocument();
    expect(screen.queryByText(NUDGE)).toBeNull();
  });
});
