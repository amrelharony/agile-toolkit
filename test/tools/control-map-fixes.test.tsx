import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Control map: "Implemented & ready for audit review" showed for Verified
 * controls too. Each done status now gets its own note.
 *
 * T065: the status menu sets Verified with no evidence, and the row still
 * said "Verified: audited, evidence checked." A Verified control now says
 * that only with evidence attached, says "Marked verified, no evidence
 * attached." without, and the KPI row counts the Verified controls that
 * have evidence.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const out = vi.hoisted(() => ({ prompt: "", rows: [] as string[][] }));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    out.prompt = config.prompts[0]?.prompt ?? "";
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: { rows: string[][] } }) => {
    out.rows = csvData.rows;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { ControlMapClient } from "@/app/(tools)/control-map/control-map-client";

const control = (id: string, controlId: string, status: string, evidenceLinks: string[] = []) => ({
  id,
  controlId,
  framework: "soc2",
  title: `Control ${controlId}`,
  status,
  evidenceLinks,
});

beforeEach(() => {
  useWorkspaceStore.setState({
    controlMaps: [
      {
        id: "controlMap:current",
        controls: [
          control("c1", "CC1.1", "implemented"),
          control("c2", "CC2.1", "verified", ["https://wiki.example/cc2-access-review"]),
          control("c3", "CC3.1", "in_progress"),
          control("c4", "CC4.1", "verified"),
        ],
      },
    ] as never,
  });
});

describe("Control map status notes", () => {
  it("says 'ready for audit review' only for Implemented, and 'evidence checked' only for Verified with evidence", () => {
    render(<ControlMapClient />);
    expect(screen.getAllByText("Implemented & ready for audit review.")).toHaveLength(1);
    expect(screen.getAllByText("Verified: audited, evidence checked.")).toHaveLength(1);
  });

  it("says a Verified control with no evidence was only marked verified (T065)", () => {
    render(<ControlMapClient />);
    expect(screen.getAllByText("Marked verified, no evidence attached.")).toHaveLength(1);
  });

  it("says 'evidence checked' once evidence is added to a bare Verified control (T065)", () => {
    render(<ControlMapClient />);
    fireEvent.change(screen.getByLabelText("New evidence link for CC4.1"), {
      target: { value: "https://wiki.example/cc4-runbook" },
    });
    fireEvent.click(screen.getByLabelText("Add evidence link to CC4.1"));
    expect(screen.queryByText("Marked verified, no evidence attached.")).toBeNull();
    expect(screen.getAllByText("Verified: audited, evidence checked.")).toHaveLength(2);
  });

  it("counts the Verified controls that have evidence next to % verified (T065)", () => {
    render(<ControlMapClient />);
    const tile = screen.getByText("Verified with evidence").parentElement!.parentElement!;
    expect(tile).toHaveTextContent(/^Verified with evidence\s*1\s*of 2 verified$/);
  });
});

/**
 * A link an agent stored was put on the page as it was: one without https://
 * opened a missing page of this site, and a javascript: one could be pressed.
 */
describe("Control map stored evidence links", () => {
  it("opens one without https:// where it means to, and shows an unsafe one as text", () => {
    useWorkspaceStore.setState({
      controlMaps: [
        {
          id: "controlMap:current",
          controls: [
            control("c1", "CC6.1", "implemented", [
              "https://example.com/audit.pdf",
              "wiki.acme.com/access-review",
              "javascript:void(0)",
            ]),
          ],
        },
      ] as never,
    });
    render(<ControlMapClient />);
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://example.com/audit.pdf",
      "https://wiki.acme.com/access-review",
    ]);
    expect(screen.getByText("javascript:void(0)").closest("a")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Remove evidence link" })).toHaveLength(3);
  });
});

describe("Control map order", () => {
  it("lists CC6.10 after CC6.2, as the standard does, on the page and in what leaves it", () => {
    useWorkspaceStore.setState({
      controlMaps: [
        {
          id: "controlMap:current",
          controls: [
            control("a", "CC6.10", "in_progress"),
            { ...control("b", "A.8.10", "in_progress"), framework: "iso27001" },
            control("c", "CC6.2", "in_progress"),
            { ...control("d", "A.8.9", "in_progress"), framework: "iso27001" },
            control("e", "CC6.1", "in_progress"),
          ],
        },
      ] as never,
    });
    render(<ControlMapClient />);
    const order = ["A.8.9", "A.8.10", "CC6.1", "CC6.2", "CC6.10"];
    const bins = screen.getAllByRole("button", { name: /^Remove (A|CC)/ });
    expect(bins.map((b) => b.getAttribute("aria-label")!.slice(7))).toEqual(order);
    expect(out.rows.map((r) => r[0])).toEqual(order);
    expect(out.prompt.match(/^\| (A|CC)[\d.]+/gm)!.map((m) => m.slice(2))).toEqual(order);
  });
});
