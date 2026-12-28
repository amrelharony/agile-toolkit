import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  ENTITY_ROW_MAX_BYTES,
  type Release,
  type ReleaseReadiness,
  type Story,
} from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

/**
 * Release Readiness's release notes (tools plan, phase 2, N06): on each
 * release card, its stories (linked from the done ones since the previous
 * ship, unlinked with Undo), then notes drafted without AI (or by Amr),
 * used only when the person says so, saved with Undo, copied without a
 * toast; ticket keys only for the team; the line after a reopen; the
 * example's gates unchanged; the Markdown's notes section; history with ids
 * and words like "ai" only.
 */

const h = vi.hoisted(() => ({
  logs: [] as { action: string; payload: Record<string, unknown> }[],
}));
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuthOptional: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, context }: { markdown?: string; context?: string }) => (
    <pre data-testid={context ? "notes-export" : "export-markdown"}>{markdown}</pre>
  ),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload: Record<string, unknown>) => h.logs.push({ action, payload }),
  }),
}));
vi.mock("@/app/(tools)/release-readiness/charts", () => ({
  GatePassControlChart: () => null,
  SkippedGatesChart: () => null,
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

import { ReleaseReadinessClient } from "@/app/(tools)/release-readiness/release-readiness-client";
import { dayLabel } from "@/app/(tools)/release-readiness/text";
import { RELEASE_DOC_ID } from "@/lib/releases/gates";
import { addDays } from "@/lib/flow/days";
import { todayIso } from "@/lib/sprints/series";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const TODAY = todayIso();
const on = (n: number) => addDays(TODAY, n) as string;
const doneAt = (n: number) => new Date(`${on(n)}T12:00:00`).toISOString();

const story = (id: string, daysAgo: number | null, over: Partial<Story> = {}): Story => ({
  id,
  title: `Story ${id}`,
  status: "done",
  ...(daysAgo !== null ? { doneAt: doneAt(-daysAgo) } : {}),
  ...over,
});
const shipped = (over: Partial<Release> = {}): Release => ({
  id: "r1",
  name: "v1",
  plannedDate: on(-10),
  status: "shipped",
  shippedDate: on(-10),
  gates: {},
  ...over,
});
const planning = (over: Partial<Release> = {}): Release => ({
  id: "r2",
  name: "v2",
  plannedDate: on(5),
  status: "planning",
  gates: {},
  ...over,
});
const seed = (releases: Release[], stories: Story[]) =>
  useWorkspaceStore.setState({
    releaseReadinesses: [{ id: RELEASE_DOC_ID, releases } as ReleaseReadiness],
    stories,
    featureFlags: [],
    definitionsOfDone: [],
    retroBoards: [],
    epicRoadmaps: [],
  });
const STORIES = [
  story("s1", 5, { title: "Fix the login crash", ticketKey: "APP-9" }),
  story("s2", 2, { title: "Search by name", ticketKey: "APP-10" }),
  story("s3", null, { title: "Dark mode", status: "in_progress" }),
];

const ws = () => useWorkspaceStore.getState();
const stored = (id: string) =>
  (ws().releaseReadinesses ?? [])
    .find((d) => d.id === RELEASE_DOC_ID)
    ?.releases.find((r) => r.id === id);
const logged = (action: string) => h.logs.filter((l) => l.action === action).map((l) => l.payload);
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <ReleaseReadinessClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const card = (name: string) =>
  screen.getByRole("heading", { level: 3, name }).closest("article") as HTMLElement;
const openNotes = (name: string) => {
  fireEvent.click(within(card(name)).getByRole("button", { name: /^Stories and release notes/ }));
  return within(screen.getByRole("region", { name: `Stories and release notes for ${name}` }));
};

beforeEach(() => {
  toastSpy.mockReset();
  h.logs.length = 0;
});

describe("linking the stories a release ships", () => {
  it("starts closed, and suggests the stories done since the previous ship", () => {
    seed([planning(), shipped()], [...STORIES, story("old", 20)]);
    renderPage();
    expect(
      within(card("v2")).getByRole("button", { name: /^Stories and release notes/ })
    ).toHaveAttribute("aria-expanded", "false");
    const panel = openNotes("v2");
    expect(
      panel.getByText(/The Definition of Done gate and DORA's lead time read/)
    ).toBeInTheDocument();
    expect(panel.getByLabelText(/Fix the login crash/)).toBeInTheDocument();
    expect(panel.getByLabelText(/Search by name/)).toBeInTheDocument();
    expect(panel.queryByLabelText(/Story old/)).toBeNull();
    expect(panel.queryByLabelText(/Dark mode/)).toBeNull();
  });

  it("labels a suggested story with the local day it was done, the day it is counted by", () => {
    // Done on that day here, at a time whose UTC day differs wherever the zone
    // allows: just after midnight east of UTC, late in the evening west of it.
    const [y, m, d] = on(-2).split("-").map(Number);
    const west = new Date(y, m - 1, d).getTimezoneOffset() >= 0;
    const at = new Date(y, m - 1, d, west ? 23 : 0, 30).toISOString();
    seed([planning(), shipped()], [story("s9", null, { title: "Late fix", doneAt: at })]);
    renderPage();
    const panel = openNotes("v2");
    expect(panel.getByLabelText(/Late fix/)).toHaveAccessibleName(
      new RegExp(`^Late fix\\s*done ${dayLabel(on(-2))}$`)
    );
  });

  it("links the picked stories with Undo, logging the count", () => {
    seed([planning(), shipped()], STORIES);
    renderPage();
    const panel = openNotes("v2");
    fireEvent.click(panel.getByLabelText(/Fix the login crash/));
    fireEvent.click(panel.getByLabelText(/Search by name/));
    fireEvent.click(panel.getByRole("button", { name: "Link 2 stories" }));
    expect(stored("r2")?.storyIds).toEqual(["s1", "s2"]);
    expect(logged("stories_linked")).toEqual([{ releaseId: "r2", count: 2 }]);
    undoLast();
    expect(stored("r2")?.storyIds).toBeUndefined();
  });

  it("unlinks a story with Undo, and says which linked stories aren't done", () => {
    seed([planning({ storyIds: ["s1", "s3"] }), shipped()], STORIES);
    renderPage();
    const panel = openNotes("v2");
    expect(panel.getByText(/Not done yet, left out of the notes: Dark mode/)).toBeInTheDocument();
    fireEvent.click(panel.getByRole("button", { name: "Unlink Fix the login crash" }));
    expect(stored("r2")?.storyIds).toEqual(["s3"]);
    undoLast();
    expect(stored("r2")?.storyIds).toEqual(["s1", "s3"]);
  });
});

describe("Undo takes back only its own change", () => {
  /** Press Undo on the toast whose label starts with `label`. */
  const undo = (label: string) => {
    const call = toastSpy.mock.calls.find((c) => String(c[0]).startsWith(label));
    expect(call, `toast "${label}"`).toBeTruthy();
    act(() => (call![1] as { action: { onClick: () => void } }).action.onClick());
  };
  const link = (panel: ReturnType<typeof openNotes>, title: RegExp) => {
    fireEvent.click(panel.getByLabelText(title));
    fireEvent.click(panel.getByRole("button", { name: "Link 1 story" }));
  };

  it("the gates ticked after a link stay when the link is undone", () => {
    seed([planning(), shipped()], STORIES);
    renderPage();
    link(openNotes("v2"), /Fix the login crash/);
    fireEvent.click(within(card("v2")).getByRole("checkbox", { name: "Security review" }));
    fireEvent.click(within(card("v2")).getByRole("checkbox", { name: "Rollback tested" }));
    undo("Linked 1 story");
    expect(stored("r2")?.storyIds).toBeUndefined();
    expect(stored("r2")?.gates).toEqual({ security_review: true, rollback_tested: true });
    expect(within(card("v2")).getByRole("checkbox", { name: "Security review" })).toBeChecked();
  });

  it("a story linked later stays when the first link is undone", () => {
    seed([planning(), shipped()], STORIES);
    renderPage();
    const panel = openNotes("v2");
    link(panel, /Fix the login crash/);
    link(panel, /Search by name/);
    expect(stored("r2")?.storyIds).toEqual(["s1", "s2"]);
    undo("Linked 1 story");
    expect(stored("r2")?.storyIds).toEqual(["s2"]);
  });

  it("the notes saved after a ship stay when the ship is undone", () => {
    seed([planning({ gates: { security_review: true }, storyIds: ["s1"] }), shipped()], STORIES);
    renderPage();
    fireEvent.click(within(card("v2")).getByRole("button", { name: "Ship v2" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Ship with/ }));
    expect(stored("r2")?.status).toBe("shipped");
    const panel = openNotes("v2");
    fireEvent.change(panel.getByLabelText(/^Release notes for v2/), {
      target: { value: "Logging in no longer crashes." },
    });
    fireEvent.click(panel.getByRole("button", { name: "Save notes" }));
    undo("Shipped “v2”");
    const now = stored("r2")!;
    expect(now.releaseNotes?.text).toBe("Logging in no longer crashes.");
    expect(now).toMatchObject({ status: "planning", gates: { security_review: true } });
    for (const key of ["shippedDate", "gateIds", "gatesOpenAtShip"])
      expect(now).not.toHaveProperty(key);
  });

  it("undoing a reopen puts the ship back whole, with its frozen gates", () => {
    const before = shipped({
      status: "rolled_back",
      rolledBackAt: on(-9),
      gates: { security_review: true },
      gatesOpenAtShip: 8,
    });
    seed([before], STORIES);
    renderPage();
    fireEvent.click(within(card(before.name)).getByRole("button", { name: /^Reopen/ }));
    expect(stored(before.id)?.status).toBe("planning");
    fireEvent.click(within(card(before.name)).getByRole("checkbox", { name: "Rollback tested" }));
    undo("Reopened");
    expect(stored(before.id)).toEqual(before);
  });

  it("undoing a reopen puts back the dates it was planned for and the release it fixed", () => {
    const first = shipped({ id: "r0", name: "v0" });
    const plannedDate = on(-12);
    const before = shipped({
      status: "rolled_back",
      rolledBackAt: on(-9),
      plannedDate,
      plans: [
        { date: on(-30), on: on(-40) },
        { date: plannedDate, on: on(-31) },
      ],
      fixes: "r0",
    });
    seed([before, first], STORIES);
    renderPage();
    fireEvent.click(within(card(before.name)).getByRole("button", { name: /^Reopen/ }));
    expect(stored(before.id)).toMatchObject({ status: "planning", plans: [] });
    expect(stored(before.id)).not.toHaveProperty("fixes");
    undo("Reopened");
    expect(stored(before.id)).toEqual(before);
  });
});

describe("writing the notes", () => {
  beforeEach(() => seed([planning({ storyIds: ["s1", "s2", "s3"] }), shipped()], STORIES));

  it("drafts from the stories without AI, keeps nothing until used, then saves with Undo", () => {
    renderPage();
    const panel = openNotes("v2");
    fireEvent.click(panel.getByRole("button", { name: "Draft from the stories" }));
    const region = screen.getByRole("region", { name: "Drafted notes for v2" });
    const draft = within(region);
    expect(draft.getByText(/Drafted from the stories, without AI/)).toBeInTheDocument();
    expect(region.textContent).toContain("New\n- Search by name\n\nFixed\n- Fix the login crash");
    expect(logged("notes_drafted")).toEqual([
      { releaseId: "r2", audience: "customers", source: "template" },
    ]);
    const box = panel.getByLabelText(/^Release notes for v2/) as HTMLTextAreaElement;
    expect(box.value).toBe("");
    fireEvent.click(draft.getByRole("button", { name: "Use this draft" }));
    expect(box.value).toMatch(/^v2: what's new/);
    expect(box.value).not.toContain("APP-9");
    expect(box.value).not.toContain("Dark mode");
    expect(stored("r2")?.releaseNotes).toBeUndefined();
    fireEvent.click(panel.getByRole("button", { name: "Save notes" }));
    expect(stored("r2")?.releaseNotes).toMatchObject({ audience: "customers" });
    expect(logged("notes_saved")).toEqual([{ releaseId: "r2", audience: "customers" }]);
    undoLast();
    expect(stored("r2")?.releaseNotes).toBeUndefined();
  });

  it("keeps ticket keys for the team", () => {
    renderPage();
    const panel = openNotes("v2");
    fireEvent.click(panel.getByRole("radio", { name: "The team" }));
    fireEvent.click(panel.getByRole("button", { name: "Draft from the stories" }));
    expect(
      within(screen.getByRole("region", { name: "Drafted notes for v2" })).getByText(
        /Fix the login crash \(APP-9\)/
      )
    ).toBeInTheDocument();
  });

  it("copies the notes in place, with no toast", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderPage();
    const panel = openNotes("v2");
    fireEvent.change(panel.getByLabelText(/^Release notes for v2/), { target: { value: "Hello" } });
    await act(async () => {
      fireEvent.click(panel.getByRole("button", { name: "Copy notes" }));
    });
    expect(writeText).toHaveBeenCalledWith("Hello");
    expect(toastSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("notes-export").textContent).toContain("## Release notes — v2");
  });

  it("refuses notes over 3,000 characters", () => {
    renderPage();
    const panel = openNotes("v2");
    fireEvent.change(panel.getByLabelText(/^Release notes for v2/), {
      target: { value: "x".repeat(3001) },
    });
    expect(panel.getByRole("alert")).toHaveTextContent(/Keep the notes to 3,000 characters/);
    expect(panel.getByRole("button", { name: "Save notes" })).toBeDisabled();
  });
});

describe("one synced row for every release", () => {
  /** v2 and v1, v1's description padded to leave `room` bytes under the row's cap. */
  const nearCap = (room: number, over: Partial<Release> = {}) => {
    const base = { id: RELEASE_DOC_ID, releases: [planning(over), shipped({ description: "" })] };
    const fill = ENTITY_ROW_MAX_BYTES - room - jsonBytes(base);
    return [planning(over), shipped({ description: "x".repeat(fill) })];
  };

  it("refuses notes that would make the list too big to save, saving nothing", () => {
    // A full save in 3-byte text is about 9 KB: 4 KB of room is too little.
    seed(nearCap(4000, { storyIds: ["s1"] }), STORIES);
    renderPage();
    const panel = openNotes("v2");
    const box = panel.getByLabelText(/^Release notes for v2/);
    fireEvent.change(box, { target: { value: "界".repeat(3000) } });
    fireEvent.click(panel.getByRole("button", { name: "Save notes" }));
    expect(panel.getByRole("alert")).toHaveTextContent(
      "These notes would make the release list too big to save: shorten them, or remove old releases."
    );
    expect(stored("r2")?.releaseNotes).toBeUndefined();
    expect(logged("notes_saved")).toEqual([]);
    fireEvent.change(box, { target: { value: "Fixes" } });
    expect(panel.queryByRole("alert")).toBeNull();
    fireEvent.click(panel.getByRole("button", { name: "Save notes" }));
    expect(stored("r2")?.releaseNotes).toMatchObject({ text: "Fixes" });
  });

  it("refuses links that would make the list too big to save, keeping the picks", () => {
    seed(nearCap(5), STORIES);
    renderPage();
    const panel = openNotes("v2");
    fireEvent.click(panel.getByLabelText(/Fix the login crash/));
    fireEvent.click(panel.getByRole("button", { name: "Link 1 story" }));
    expect(panel.getByRole("alert")).toHaveTextContent(/Linking these would make the release list/);
    expect(stored("r2")?.storyIds).toBeUndefined();
    expect(panel.getByLabelText(/Fix the login crash/)).toBeChecked();
  });
});

describe("after a reopen, the example and the export", () => {
  it("says which ship the notes were written for", () => {
    seed(
      [
        planning({
          previousShips: [{ shippedDate: on(-3), rolledBackAt: on(-2) }],
          releaseNotes: { audience: "customers", text: "Old notes", updatedAt: doneAt(-4) },
        }),
      ],
      STORIES
    );
    renderPage();
    const panel = openNotes("v2");
    expect(
      panel.getByText(/Written for the ship on .*: check them before the next one\./)
    ).toBeInTheDocument();
    expect((panel.getByLabelText(/^Release notes for v2/) as HTMLTextAreaElement).value).toBe(
      "Old notes"
    );
  });

  it("adds the newest release's notes to the page's Markdown", () => {
    seed(
      [
        planning(),
        shipped({ releaseNotes: { audience: "team", text: "v1 notes", updatedAt: doneAt(-1) } }),
      ],
      STORIES
    );
    renderPage();
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("## Release notes — v1\n\n_For the team._\n\nv1 notes");
  });

  it("keeps the example's gates and counts, and links its own stories", () => {
    seed([], []);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(within(card("v3.4 Checkout redesign")).getByText("9 / 11 gates")).toBeInTheDocument();
    const payments = openNotes("v3.3 Payments retry");
    expect(payments.getByText(/Retry a failed card payment once/)).toBeInTheDocument();
    const checkout = openNotes("v3.4 Checkout redesign");
    expect(
      checkout.getByLabelText(/One-page checkout for signed-in customers/)
    ).toBeInTheDocument();
    expect(checkout.queryByLabelText(/Retry a failed card payment/)).toBeNull();
    fireEvent.click(checkout.getByLabelText(/One-page checkout for signed-in customers/));
    fireEvent.click(checkout.getByRole("button", { name: "Link 1 story" }));
    expect(within(card("v3.4 Checkout redesign")).getByText("9 / 11 gates")).toBeInTheDocument();
    expect(ws().stories).toEqual([]);
    expect(h.logs).toEqual([]);
  });
});

describe("typing and focus in the stories and release notes", () => {
  beforeEach(() => seed([shipped(), planning()], STORIES));
  const press = (button: HTMLElement) => {
    act(() => button.focus());
    fireEvent.click(button);
  };

  it("notes saved in another tab don't throw away what is typed here", () => {
    renderPage();
    const panel = openNotes("v2");
    const box = panel.getByLabelText<HTMLTextAreaElement>(/^Release notes for v2/);
    const saveElsewhere = (text: string) =>
      act(() =>
        seed(
          [
            shipped(),
            planning({ releaseNotes: { audience: "team", text, updatedAt: `${text} time` } }),
          ],
          STORIES
        )
      );
    // Nothing typed: the box follows what is saved.
    saveElsewhere("From tab 2");
    expect(box.value).toBe("From tab 2");
    fireEvent.change(box, { target: { value: "Ten minutes of typing" } });
    saveElsewhere("From tab 2 again");
    expect(box).toBeInTheDocument();
    expect(box.value).toBe("Ten minutes of typing");
  });

  it("saving goes on to Copy notes, clearing back to the box, and Undo shows the old notes", async () => {
    renderPage();
    const panel = openNotes("v2");
    const box = panel.getByLabelText<HTMLTextAreaElement>(/^Release notes for v2/);
    fireEvent.change(box, { target: { value: "First words " } });
    press(panel.getByRole("button", { name: "Save notes" }));
    await waitFor(() => expect(panel.getByRole("button", { name: /^Copy notes/ })).toHaveFocus());
    fireEvent.change(box, { target: { value: "" } });
    press(panel.getByRole("button", { name: "Clear notes" }));
    expect(box).toHaveFocus();
    undoLast();
    expect(box.value).toBe("First words");
  });

  it("linking and unlinking go on to the next story to add, else to the panel's line", async () => {
    renderPage();
    const panel = openNotes("v2");
    fireEvent.click(panel.getByLabelText(/^Search by name/));
    press(panel.getByRole("button", { name: "Link 1 story" }));
    await waitFor(() => expect(panel.getByLabelText(/^Fix the login crash/)).toHaveFocus());
    fireEvent.click(panel.getByLabelText(/^Fix the login crash/));
    press(panel.getByRole("button", { name: "Link 1 story" }));
    await waitFor(() =>
      expect(
        within(card("v2")).getByRole("button", { name: /^Stories and release notes/ })
      ).toHaveFocus()
    );
    press(panel.getByRole("button", { name: "Unlink Search by name" }));
    await waitFor(() =>
      expect(panel.getByRole("button", { name: "Unlink Fix the login crash" })).toHaveFocus()
    );
  });
});
