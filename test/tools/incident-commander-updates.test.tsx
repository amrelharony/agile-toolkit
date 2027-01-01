import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { registry } from "@/lib/actions/registry";
import type { IncidentCommander } from "@/lib/stores/workspace-types";

/**
 * Audit V3 T058: the email template promised another update within 30
 * minutes for every incident, a SEV-4 with no commander included, and a
 * status change (Mark mitigated, Mark resolved, or the agents' set_status)
 * left nothing on the timeline. The promise now follows the severity
 * matrix and names no time until a commander is named, and a status change
 * adds "Status set to …" to the timeline, on the page and from the agents.
 */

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

import "@/lib/actions/tools/incident-commander";
import { IncidentCommanderClient } from "@/app/(tools)/incident-commander/incident-commander-client";
import { nextUpdateLine } from "@/app/(tools)/incident-commander/helpers";

const ID = "incidentCommander:current";
const incident = (severity: string, commander?: string) => ({
  id: "i1",
  title: "Checkout down",
  severity,
  status: "active",
  openedAt: "2026-12-18T10:00:00.000Z",
  commander,
  timeline: [],
});
const seed = (i: ReturnType<typeof incident>) =>
  useWorkspaceStore.setState({ incidentCommanders: [{ id: ID, incidents: [i] }] as never });
const stored = () =>
  (useWorkspaceStore.getState().incidentCommanders as IncidentCommander[] | undefined)?.[0]
    ?.incidents[0];

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };

beforeEach(() => seed(incident("sev2", "Ada")));

it("refuses a declaration even one minute ahead", () => {
  const now = new Date("2026-12-19T12:00:01Z");
  const clock = vi.spyOn(Date, "now").mockReturnValue(now.getTime());
  try {
    const { container } = render(<IncidentCommanderClient />);
    fireEvent.change(container.querySelector("#ic-title")!, { target: { value: "Future test" } });
    const started = container.querySelector('input[type="datetime-local"]')!;
    const next = new Date(now.getTime() + 60000);
    const local = new Date(next.getTime() - next.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    fireEvent.change(started, { target: { value: local } });
    fireEvent.click(screen.getByRole("button", { name: "Declare incident" }));
    expect(screen.getByText("That time hasn't come yet.")).toBeVisible();
    expect(stored()?.title).toBe("Checkout down");
  } finally {
    clock.mockRestore();
  }
});

describe("Incident Commander: the email's next update (T058)", () => {
  it("promises 30 minutes only for SEV-1 and SEV-2 with a commander", () => {
    const thirty =
      "We will follow up with another update within 30 minutes or sooner if status changes.";
    expect(nextUpdateLine({ severity: "sev1", commander: "Ada" })).toBe(thirty);
    expect(nextUpdateLine({ severity: "sev2", commander: "Ada" })).toBe(thirty);
    expect(nextUpdateLine({ severity: "sev3", commander: "Ada" })).toBe(
      "We will follow up during business hours, or sooner if status changes."
    );
    expect(nextUpdateLine({ severity: "sev4", commander: "Ada" })).toBe(
      "We will follow up when the status changes."
    );
    expect(nextUpdateLine({ severity: "sev1" })).toBe(
      "We will follow up once an incident commander is named."
    );
  });

  it("shows that line in the email template on the card", () => {
    seed(incident("sev4"));
    render(<IncidentCommanderClient />);
    const email = screen.getByText(/^Subject: \[SEV-4\]/);
    expect(email).toHaveTextContent("We will follow up once an incident commander is named.");
    expect(email).not.toHaveTextContent("30 minutes");
  });
});

describe("Incident Commander: a status change goes on the timeline (T058)", () => {
  it("on the page, under the commander's name", () => {
    render(<IncidentCommanderClient />);
    fireEvent.click(screen.getByRole("button", { name: "Mark mitigated" }));
    expect(stored()?.status).toBe("mitigated");
    expect(stored()?.timeline).toEqual([
      expect.objectContaining({ author: "Ada", text: "Status set to mitigated." }),
    ]);
    expect(screen.getByText("Status set to mitigated.")).toBeInTheDocument();
  });

  it("from the agents' set_status, and not for the status it already has", async () => {
    const set = registry.get("tool.incident_commander.set_status")!;
    await set.handler({ incidentId: "i1", status: "resolved" }, ctx);
    await set.handler({ incidentId: "i1", status: "resolved" }, ctx);
    expect(stored()?.status).toBe("resolved");
    expect(stored()?.timeline).toEqual([
      expect.objectContaining({ author: "agent", text: "Status set to resolved." }),
    ]);
  });
});
