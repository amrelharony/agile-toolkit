import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { StandupEntry } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";
import { addDays } from "@/lib/impediments/model";

/** One blocker said on three days: one row, and one Resolve closes it. */

type ToastOptions = { action?: { label: string; onClick: () => void } };
const toastSpy = vi.hoisted(() =>
  Object.assign(
    vi.fn<(label: string, opts?: ToastOptions) => string>(() => "toast-1"),
    { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() }
  )
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { StandupClient } from "@/app/(tools)/standup/standup-client";

const TODAY = todayLocalISO();
const day = (n: number) => addDays(TODAY, n);
const entry = (id: string, date: string, extra: Partial<StandupEntry> = {}): StandupEntry => ({
  id,
  member: "Ana",
  date,
  yesterday: "y",
  today: "t",
  blockers: "Waiting for the test keys",
  timestamp: Date.now(),
  ...extra,
});

const openIds = () =>
  (useWorkspaceStore.getState().standupEntries ?? [])
    .filter((e) => !e.blockerResolved)
    .map((e) => e.id)
    .sort();

function renderStandup() {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <StandupClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
}
const openTab = (name: RegExp) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

beforeEach(() => {
  toastSpy.mockClear();
  localStorage.clear();
  useWorkspaceStore.setState({
    teamMembers: [],
    asyncUpdates: [],
    sprints: [],
    stories: [],
    impediments: [],
    standupEntries: [entry("m", day(-2)), entry("t", day(-1)), entry("w", TODAY)],
  });
});

describe("one blocker said on three days", () => {
  it("is one row, two days old, and says on how many days it came up", () => {
    renderStandup();
    expect(screen.getByText(/1 open blocker, 2 days old\./)).toBeInTheDocument();
    // Today's card gives the blocker's age, not today's.
    const card = screen.getByRole("article", { name: "Ana's update" });
    expect(within(card).getByText("2 days old")).toBeInTheDocument();

    openTab(/^Blockers/);
    const list = screen.getByRole("region", { name: /open blockers/i });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Said on 3 days")).toBeInTheDocument();
  });

  it("Resolve closes every copy, and Undo opens exactly those again", () => {
    renderStandup();
    fireEvent.click(screen.getByRole("button", { name: "Mark resolved: Ana's blocker" }));
    expect(openIds()).toEqual([]);
    expect(screen.getByText(/no open blockers\./)).toBeInTheDocument();
    const [label, opts] = toastSpy.mock.calls.at(-1)!;
    expect(label).toBe("Resolved Ana's blocker on all 3 days");
    act(() => opts?.action?.onClick());
    expect(openIds()).toEqual(["m", "t", "w"]);
  });

  it("Undo leaves a copy alone that was changed since", () => {
    renderStandup();
    fireEvent.click(screen.getByRole("button", { name: "Mark resolved: Ana's blocker" }));
    const opts = toastSpy.mock.calls.at(-1)![1];
    act(() => {
      const s = useWorkspaceStore.getState();
      const t = s.standupEntries!.find((e) => e.id === "t")!;
      s.upsertStandupEntry({ ...t, blockers: "Something else" });
    });
    act(() => opts?.action?.onClick());
    expect(openIds()).toEqual(["m", "w"]);
  });

  it("Reopen brings the whole blocker back", () => {
    renderStandup();
    openTab(/^Blockers/);
    fireEvent.click(screen.getByRole("button", { name: "Resolve Ana's blocker" }));
    const done = screen.getByRole("region", { name: /^resolved$/i });
    expect(within(done).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(within(done).getByRole("button", { name: "Reopen Ana's blocker" }));
    expect(openIds()).toEqual(["m", "t", "w"]);
  });

  /** Said and resolved, then said again and resolved again, both on the page. */
  const twice = () => {
    useWorkspaceStore.setState({ standupEntries: [entry("old", day(-19))] });
    renderStandup();
    openTab(/^Blockers/);
    fireEvent.click(screen.getByRole("button", { name: "Resolve Ana's blocker" }));
    act(() => useWorkspaceStore.getState().upsertStandupEntry(entry("new", TODAY)));
    fireEvent.click(screen.getByRole("button", { name: "Resolve Ana's blocker" }));
    expect(openIds()).toEqual([]);
  };
  const done = () => screen.getByRole("region", { name: /^resolved$/i });

  it("Reopen opens what one Resolve closed, not the time before it", () => {
    twice();
    // Two blockers, a row each, the latest first.
    const rows = within(done()).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(done()).queryByText(/said on/i)).toBeNull();
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Reopen Ana's blocker" }));
    expect(openIds()).toEqual(["new"]);
    expect(screen.getByText(/1 open blocker, raised today\./)).toBeInTheDocument();
    expect(within(done()).getAllByRole("listitem")).toHaveLength(1);
  });

  it("Reopen on the first time opens the later one too: a later resolve covers it", () => {
    twice();
    const rows = within(done()).getAllByRole("listitem");
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Reopen Ana's blocker" }));
    expect(openIds()).toEqual(["new", "old"]);
    // Undo closes each as its own Resolve had.
    act(() => toastSpy.mock.calls.at(-1)![1]?.action?.onClick());
    expect(openIds()).toEqual([]);
    expect(within(done()).getAllByRole("listitem")).toHaveLength(2);
  });

  it("Reopen moves focus to the open row the copy joins", async () => {
    useWorkspaceStore.setState({
      standupEntries: [entry("m", day(-2), { blockerResolved: true }), entry("w", TODAY)],
    });
    renderStandup();
    openTab(/^Blockers/);
    fireEvent.click(within(done()).getByRole("button", { name: "Reopen Ana's blocker" }));
    expect(openIds()).toEqual(["m", "w"]);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Resolve Ana's blocker" })
      )
    );
  });

  it("sends the DRI any day named, as the row shows it", async () => {
    useWorkspaceStore.setState({
      standupEntries: [
        entry("m", day(-1), { mode: "async", blockerDri: "Bo" }),
        entry("w", TODAY, { mode: "live" }),
      ],
    });
    renderStandup();
    // Today's card, whose own copy names nobody, says who too.
    const card = screen.getByRole("article", { name: "Ana's update" });
    expect(within(card).getByText("DRI:").parentElement?.textContent).toBe("DRI: Bo");
    openTab(/^Blockers/);
    const list = screen.getByRole("region", { name: /open blockers/i });
    fireEvent.pointerDown(within(list).getByRole("button", { name: /^Send to…/ }), {
      button: 0,
      ctrlKey: false,
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: /impediment/i }));
    expect(useWorkspaceStore.getState().impediments).toMatchObject([
      { title: "Waiting for the test keys", owner: "Bo" },
    ]);
  });

  it("a DRI cleared on today's update stays cleared, and is no one's impediment", async () => {
    useWorkspaceStore.setState({
      standupEntries: [
        entry("m", day(-1), { mode: "async", blockerDri: "Bo" }),
        entry("w", TODAY, { mode: "async", blockerDri: "Bo" }),
      ],
    });
    renderStandup();
    const card = () => screen.getByRole("article", { name: "Ana's update" });
    fireEvent.click(within(card()).getByRole("button", { name: "Edit Ana's update" }));
    fireEvent.change(within(card()).getByLabelText(/^Who can clear it/), {
      target: { value: "" },
    });
    fireEvent.click(within(card()).getByRole("button", { name: "Save" }));
    expect(within(card()).queryByText("DRI:")).toBeNull();
    fireEvent.pointerDown(within(card()).getByRole("button", { name: /^Send to…/ }), {
      button: 0,
      ctrlKey: false,
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: /impediment/i }));
    const [impediment] = useWorkspaceStore.getState().impediments;
    expect(impediment).toMatchObject({ title: "Waiting for the test keys" });
    expect(impediment.owner).toBeUndefined();
    openTab(/^Blockers/);
    expect(screen.queryByText("DRI:")).toBeNull();
  });

  describe("a name an earlier day gave", () => {
    const card = () => screen.getByRole("article", { name: "Ana's update" });
    const shown = () => within(card()).queryByText("DRI:")?.parentElement?.textContent;
    const today = () =>
      (useWorkspaceStore.getState().standupEntries ?? []).find((e) => e.id === "w")!;
    const field = (label: RegExp) => within(card()).getByLabelText(label);
    const edit = (label: RegExp, value: string) => {
      fireEvent.click(within(card()).getByRole("button", { name: "Edit Ana's update" }));
      fireEvent.change(field(label), { target: { value } });
    };
    const save = () => fireEvent.click(within(card()).getByRole("button", { name: "Save" }));

    beforeEach(() => {
      useWorkspaceStore.setState({
        standupEntries: [
          entry("m", day(-1), { mode: "async", blockerDri: "Bo" }),
          entry("w", TODAY, { mode: "async" }),
        ],
      });
      renderStandup();
    });

    it("stays when today's update left it blank, and an edit of other words leaves it", () => {
      expect(shown()).toBe("DRI: Bo");
      edit(/^Today/, "Pairing");
      expect(field(/^Who can clear it/)).toHaveValue("Bo");
      save();
      expect(shown()).toBe("DRI: Bo");
      expect(today()).toMatchObject({ today: "Pairing" });
      expect(today()).not.toHaveProperty("blockerDri");
    });

    it("can be taken away in the editor, and stays away after the next edits", () => {
      edit(/^Who can clear it/, "");
      save();
      expect(shown()).toBeUndefined();
      edit(/^Today/, "Pairing");
      expect(field(/^Who can clear it/)).toHaveValue("");
      save();
      expect(shown()).toBeUndefined();
      edit(/^Blockers/, "waiting for the test keys.");
      save();
      expect(shown()).toBeUndefined();
      edit(/^Who can clear it/, "Cy");
      save();
      expect(shown()).toBe("DRI: Cy");
    });

    it("goes with the words it is shown beside when those are edited", () => {
      edit(/^Blockers/, "Waiting for the staging keys");
      save();
      expect(shown()).toBe("DRI: Bo");
      expect(today().blockerDri).toBe("Bo");
    });
  });

  describe("a live update edited in place", () => {
    const card = () => screen.getByRole("article", { name: "Ana's update" });
    const dri = () => within(card()).queryByLabelText(/^Who can clear it/);
    const change = (label: RegExp, value: string) =>
      fireEvent.change(within(card()).getByLabelText(label), { target: { value } });
    const edit = (own: Partial<StandupEntry>) => {
      useWorkspaceStore.setState({
        standupEntries: [
          entry("m", day(-1), { mode: "async", blockerDri: "Bo" }),
          entry("w", TODAY, { mode: "live", ...own }),
        ],
      });
      renderStandup();
      fireEvent.click(within(card()).getByRole("button", { name: "Edit Ana's update" }));
    };
    const save = () => {
      fireEvent.click(within(card()).getByRole("button", { name: "Save" }));
      return (useWorkspaceStore.getState().standupEntries ?? []).find((e) => e.id === "w")!;
    };

    it("shows the name it kept from an async one, to change or take away", () => {
      edit({ blockerDri: "Cy" });
      expect(dri()).toHaveValue("Cy");
      change(/^Who can clear it/, "");
      // It stays while it is empty, so another name can be typed.
      expect(dri()).toHaveValue("");
      change(/^Blockers/, "Staging is down");
      expect(save()).toMatchObject({ blockers: "Staging is down", blockerDri: "" });
      expect(within(card()).queryByText("DRI:")).toBeNull();
    });

    it("asks for no name when it has none itself", () => {
      edit({});
      expect(dri()).toBeNull();
      change(/^Blockers/, "Staging is down");
      expect(save()).not.toHaveProperty("blockerDri");
      expect(within(card()).queryByText("DRI:")).toBeNull();
    });
  });

  it("the copy that was sent doesn't bring back a name taken away since", async () => {
    // Its impediment was deleted, so it can be sent again.
    const link = { route: "impediment" as const, targetId: "gone", at: `${day(-1)}T09:00:00.000Z` };
    useWorkspaceStore.setState({
      standupEntries: [
        entry("m", day(-1), { mode: "async", blockerDri: "Bo", sentTo: [link] }),
        entry("w", TODAY, { mode: "async", blockerDri: "" }),
      ],
    });
    renderStandup();
    openTab(/^Blockers/);
    const list = screen.getByRole("region", { name: /open blockers/i });
    expect(within(list).queryByText("DRI:")).toBeNull();
    fireEvent.pointerDown(within(list).getByRole("button", { name: /^Send to…/ }), {
      button: 0,
      ctrlKey: false,
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: /impediment/i }));
    expect(useWorkspaceStore.getState().impediments).toHaveLength(1);
    expect(useWorkspaceStore.getState().impediments[0].owner).toBeUndefined();
  });

  it("a copy sent to Impediments counts for the whole blocker", () => {
    useWorkspaceStore.setState({
      standupEntries: [
        entry("m", day(-1), {
          sentTo: [{ route: "impediment", targetId: "imp-1", at: "2026-12-14T09:00:00.000Z" }],
        }),
        entry("w", TODAY),
      ],
      impediments: [
        {
          id: "imp-1",
          title: "Waiting for the test keys",
          description: "",
          severity: "high",
          status: "open",
          raisedAt: day(-1),
        } as never,
      ],
    });
    renderStandup();
    const card = screen.getByRole("article", { name: "Ana's update" });
    expect(
      within(card).getByRole("button", { name: /^Send to… Waiting for the test keys \(sent\)/ })
    ).toBeInTheDocument();
  });
});
