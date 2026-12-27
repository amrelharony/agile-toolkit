import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const toasts = vi.hoisted(() => [] as { label: string; undo?: () => void }[]);
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(
    (label: string, opts?: { action?: { onClick: () => void } }) =>
      toasts.push({ label, undo: opts?.action?.onClick }),
    { dismiss: vi.fn(), error: (label: string) => toasts.push({ label }) }
  ),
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
  toasts.length = 0;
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

const stored = () => useWorkspaceStore.getState().controlMaps![0].controls;
const press = (button: HTMLElement) => {
  act(() => button.focus());
  fireEvent.click(button);
};

describe("Control map: removing hands the focus on, and can be undone", () => {
  const seed = (...links: string[]) =>
    useWorkspaceStore.setState({
      controlMaps: [
        { id: "controlMap:current", controls: [control("c1", "CC1.1", "verified", links)] },
      ] as never,
    });

  it("an evidence link comes back at its place, beside one added since", async () => {
    seed("https://a.example/", "https://b.example/", "https://c.example/");
    render(<ControlMapClient />);
    const bins = () => screen.getAllByRole("button", { name: "Remove evidence link" });
    press(bins()[1]);
    expect(stored()[0].evidenceLinks).toEqual(["https://a.example/", "https://c.example/"]);
    expect(toasts.at(-1)?.label).toBe("Removed an evidence link from CC1.1");
    await waitFor(() => expect(bins()[1]).toHaveFocus());

    fireEvent.change(screen.getByLabelText("New evidence link for CC1.1"), {
      target: { value: "d.example" },
    });
    fireEvent.click(screen.getByLabelText("Add evidence link to CC1.1"));
    act(() => toasts.at(-1)!.undo!());
    expect(stored()[0].evidenceLinks).toEqual([
      "https://a.example/",
      "https://b.example/",
      "https://c.example/",
      "https://d.example/",
    ]);
  });

  it("the last link hands it to the box for a new one, a control to the next control", async () => {
    render(<ControlMapClient />);
    press(screen.getByRole("button", { name: "Remove evidence link" }));
    await waitFor(() => expect(screen.getByLabelText("New evidence link for CC2.1")).toHaveFocus());
    press(screen.getByRole("button", { name: "Remove CC2.1" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove CC3.1" })).toHaveFocus());
  });
});

describe("Control map: the add buttons", () => {
  it("say what is missing, and keep the focus once they have added", () => {
    render(<ControlMapClient />);
    const add = screen.getByRole("button", { name: "Add control" });
    press(add);
    expect(stored()).toHaveLength(4);
    expect(screen.getByText("Enter the control ID.")).toBeInTheDocument();
    expect(screen.getByText("Enter a title.")).toBeInTheDocument();
    expect(screen.getByLabelText("Control ID")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Control ID"), { target: { value: "CC9.1" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Vendors" } });
    press(add);
    expect(stored()).toHaveLength(5);
    // Greyed out once the boxes emptied, they dropped the focus on the page.
    expect(add).toBeEnabled();
    expect(add).toHaveFocus();
    const link = screen.getByLabelText("Add evidence link to CC9.1");
    press(link);
    expect(toasts.at(-1)?.label).toBe("Evidence URL must be http(s) and well-formed");
    fireEvent.change(screen.getByLabelText("New evidence link for CC9.1"), {
      target: { value: "https://a.example" },
    });
    press(link);
    expect(link).toHaveFocus();
    expect(stored().find((c) => c.controlId === "CC9.1")?.evidenceLinks).toHaveLength(1);
  });
});

describe("Control map in two tabs", () => {
  it("a box left without typing shows what the other tab saved", () => {
    render(<ControlMapClient />);
    const owner = screen.getByLabelText("Owner for CC1.1");
    act(() => owner.focus());
    act(() =>
      useWorkspaceStore.setState({
        controlMaps: [{ id: "controlMap:current", controls: [{ ...stored()[0], owner: "Sara" }] }],
      })
    );
    act(() => owner.blur());
    expect(owner).toHaveValue("Sara");
    expect(stored()[0].owner).toBe("Sara");
  });
});
