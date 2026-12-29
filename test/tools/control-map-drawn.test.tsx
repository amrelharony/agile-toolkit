/**
 * What the control map draws beside its words: a stamp for each control's
 * status, a seal only for a framework with every control in place, and an
 * empty sheet where a verified control has no evidence.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ControlMapClient } from "@/app/(tools)/control-map/control-map-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ComplianceControl } from "@/lib/stores/workspace-types";

const control = (x: Partial<ComplianceControl> & { controlId: string }): ComplianceControl => ({
  id: x.controlId,
  framework: "soc2",
  title: "Access",
  status: "not_started",
  evidenceLinks: [],
  ...x,
});
const show = (controls: ComplianceControl[]) => {
  useWorkspaceStore.setState({ controlMaps: [{ id: "controlMap:current", controls }] });
  render(<ControlMapClient />, { wrapper: TooltipProvider });
};
/** The drawings in the smallest box that also holds this element. */
const drawnBeside = (el: HTMLElement) =>
  Array.from(el.parentElement!.querySelectorAll("[data-ink]"), (x) => x.getAttribute("data-ink"));
const sealOf = (framework: string) =>
  drawnBeside(screen.getByRole("progressbar", { name: `${framework} controls implemented` }));

beforeEach(() => {
  window.localStorage.clear();
  useWorkspaceStore.setState({ controlMaps: [] });
});
afterEach(cleanup);

describe("the figures' pictures", () => {
  const LABELS = [
    "Total controls",
    "% verified",
    "Verified with evidence",
    "Open gaps",
    "Evidence items",
  ];
  const pictures = () =>
    LABELS.map((label) =>
      screen
        .getByText(label)
        .closest(".taped")!
        .querySelector("[data-ink]")!
        .getAttribute("data-ink")
    );

  it("show what there is", () => {
    show([
      control({ controlId: "A1", status: "verified", evidenceLinks: ["https://a.example"] }),
      control({ controlId: "A2", status: "in_progress" }),
    ]);
    expect(pictures()).toEqual(["control-sheets", "stamp-verified", "proven", "gap", "evidence"]);
  });

  it("show nothing verified, no evidence and no gap at zero", () => {
    show([control({ controlId: "A1", status: "implemented" })]);
    expect(pictures()).toEqual([
      "control-sheets",
      "stamp-not-started",
      "proven-none",
      "no-gap",
      "missing-sheet",
    ]);
  });

  it("don't show a finished wall before there is a control", () => {
    show([]);
    expect(pictures()[3]).toBe("no-wall");
  });
});

describe("a control's stamp", () => {
  it("goes with the status in the menu beside it", () => {
    show([
      control({ controlId: "A1", status: "not_started" }),
      control({ controlId: "A2", status: "in_progress" }),
      control({ controlId: "A3", status: "implemented" }),
      control({ controlId: "A4", status: "verified" }),
      // A status from elsewhere, which the menu can't name either.
      control({ controlId: "A5", status: "odd" as "verified" }),
    ]);
    const stamps = ["A1", "A2", "A3", "A4", "A5"].map(
      (id) => drawnBeside(screen.getByLabelText(`Status for ${id}`))[0]
    );
    expect(stamps).toEqual([
      "stamp-not-started",
      "stamp-in-progress",
      "stamp-implemented",
      "stamp-verified",
      "stamp-not-started",
    ]);
  });
});

describe("a framework's certificate", () => {
  it("is sealed only when every control is implemented or verified", () => {
    show([
      control({ controlId: "A1", status: "implemented" }),
      control({ controlId: "A2", status: "verified" }),
      control({ controlId: "B1", framework: "hipaa", status: "implemented" }),
      control({ controlId: "B2", framework: "hipaa", status: "in_progress" }),
      control({ controlId: "C1", framework: "gdpr" }),
    ]);
    expect(sealOf("SOC 2")).toEqual(["seal"]);
    expect(sealOf("HIPAA")).toEqual(["seal-place"]);
    expect(sealOf("GDPR")).toEqual(["seal-place"]);
  });

  it("isn't sealed by rounding: 199 of 200 reads 100%, with an open place", () => {
    show(
      Array.from({ length: 200 }, (_, i) =>
        control({ controlId: `A${i}`, status: i === 0 ? "in_progress" : "verified" })
      )
    );
    expect(screen.getByText("(100%)")).toBeInTheDocument();
    expect(sealOf("SOC 2")).toEqual(["seal-place"]);
  });
});

describe("the evidence", () => {
  it("shows an empty sheet only for a verified control without any", () => {
    show([
      control({ controlId: "A1", status: "verified" }),
      control({ controlId: "A2", status: "verified", evidenceLinks: ["https://a.example/1"] }),
      control({ controlId: "A3", status: "implemented" }),
    ]);
    const note = screen.getByText("Marked verified, no evidence attached.");
    expect(note.querySelector('[data-ink="missing-sheet"]')).not.toBeNull();
    expect(document.querySelectorAll('[data-ink="missing-sheet"]')).toHaveLength(1);
    // One clip to a control that has evidence, however many sheets.
    expect(document.querySelectorAll('[data-ink="paper-clip"]')).toHaveLength(1);
  });
});
