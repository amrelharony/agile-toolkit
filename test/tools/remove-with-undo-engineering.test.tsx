import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * The engineering tools whose bin deleted a whole record on one tap, for
 * good: an RFC with its comments, a post-mortem with its timeline, a control
 * with its evidence, a threat, a runbook, a blip. Each now says what went
 * and has Undo, which puts it back in its place and leaves alone what was
 * done since.
 */

const h = vi.hoisted(() => ({ toasts: [] as { label: string; undo?: () => void }[] }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(
    (label: string, opts?: { action?: { onClick: () => void } }) =>
      h.toasts.push({ label, undo: opts?.action?.onClick }),
    { dismiss: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }
  ),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { ControlMapClient } from "@/app/(tools)/control-map/control-map-client";
import { PostMortemClient } from "@/app/(tools)/post-mortem/post-mortem-client";
import { RfcTrackerClient } from "@/app/(tools)/rfc-tracker/rfc-tracker-client";
import { RunbookScorerClient } from "@/app/(tools)/runbook-scorer/runbook-scorer-client";
import { TechRadarClient } from "@/app/(tools)/tech-radar/tech-radar-client";
import { ThreatModelClient } from "@/app/(tools)/threat-model/threat-model-client";

type Row = { id: string };
interface Case {
  tool: string;
  Tool: ComponentType;
  rows: Row[];
  /** Where the rows live: a list in the workspace store, or a key of this browser. */
  at: { list: string; id: string; field: string } | { key: string };
  bin: string;
  label: string;
}

const DAY = "2026-10-01";
const three = <T extends object>(row: (n: number) => T) =>
  [1, 2, 3].map((n) => ({ id: `r${n}`, ...row(n) }));

const CASES: Case[] = [
  {
    tool: "control-map",
    Tool: ControlMapClient,
    rows: three((n) => ({
      controlId: `CC${n}.1`,
      framework: "soc2",
      title: `Control ${n}`,
      status: "verified",
      evidenceLinks: ["https://example.com/audit.pdf"],
    })),
    at: { list: "controlMaps", id: "controlMap:current", field: "controls" },
    bin: "Remove CC2.1",
    label: "Removed CC2.1",
  },
  {
    tool: "threat-model",
    Tool: ThreatModelClient,
    rows: three((n) => ({
      service: `service-${n}`,
      category: "spoofing",
      severity: 3,
      status: "open",
      raisedAt: DAY,
    })),
    at: { list: "threatModels", id: "threatModel:current", field: "threats" },
    bin: "Remove service-2 threat",
    label: "Removed a threat to service-2",
  },
  {
    tool: "runbook-scorer",
    Tool: RunbookScorerClient,
    rows: three((n) => ({ name: `Runbook ${n}`, freshness: 4, completeness: 4 })),
    at: { list: "runbookScorers", id: "runbookScorer:current", field: "runbooks" },
    bin: "Remove Runbook 2",
    label: "Removed “Runbook 2”",
  },
  {
    tool: "post-mortem",
    Tool: PostMortemClient,
    rows: three((n) => ({
      title: `Outage ${n}`,
      incidentDate: DAY,
      status: "draft",
      contributingFactors: ["No alert"],
      timeline: [{ id: `t${n}`, ts: `${DAY}T10:00:00`, author: "Ana", text: "Paged" }],
      actions: [],
    })),
    at: { list: "postMortemLogs", id: "postMortem:current", field: "postmortems" },
    bin: "Delete Outage 2",
    label: "Deleted “Outage 2”",
  },
  {
    tool: "rfc-tracker",
    Tool: RfcTrackerClient,
    rows: three((n) => ({
      title: `RFC ${n}`,
      author: "Ana",
      status: "in_review",
      openedAt: DAY,
      reviewers: ["Ben"],
      comments: [{ id: `c${n}`, author: "Ben", ts: `${DAY}T10:00:00`, text: "Why now?" }],
    })),
    at: { key: "agile-toolkit:rfc-tracker" },
    bin: "Remove RFC 2",
    label: "Removed “RFC 2”",
  },
  {
    tool: "tech-radar",
    Tool: TechRadarClient,
    rows: three((n) => ({
      name: `Blip ${n}`,
      ring: "trial",
      quadrant: "tools",
      movedAt: `${DAY}T10:00:00.000Z`,
    })),
    at: { key: "agile-toolkit:tech-radar" },
    bin: "Remove Blip 2",
    label: "Removed “Blip 2”",
  },
];

const store = () => useWorkspaceStore.getState() as unknown as Record<string, unknown[]>;
const read = (at: Case["at"]): Row[] =>
  "key" in at
    ? (JSON.parse(localStorage.getItem(at.key) ?? "[]") as Row[])
    : (store()[at.list][0] as Record<string, Row[]>)[at.field];

beforeEach(() => {
  h.toasts.length = 0;
  localStorage.clear();
});

describe.each(CASES)("$tool: a deleted record can be brought back", (c) => {
  it("says what went, and Undo puts it back whole, in its place", () => {
    const { at } = c;
    if ("key" in at) localStorage.setItem(at.key, JSON.stringify(c.rows));
    else {
      useWorkspaceStore.setState({
        [at.list]: [{ id: at.id, [at.field]: structuredClone(c.rows) }],
      } as never);
    }
    render(<c.Tool />);
    fireEvent.click(screen.getByRole("button", { name: c.bin }));
    expect(read(at).map((r) => r.id)).toEqual(["r1", "r3"]);
    expect(h.toasts.map((t) => t.label)).toEqual([c.label]);
    act(() => h.toasts[0].undo!());
    expect(read(at)).toEqual(c.rows);
  });
});
