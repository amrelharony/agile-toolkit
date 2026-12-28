import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OrgTeam, Reteaming } from "@/lib/stores/workspace-types";

/**
 * Reteaming (P3.10): plan and follow a change to who is in which team. The
 * patterns and the example (with its check-in due), starting a change and
 * its checks, `?team=` and `?reteaming=`, the people board (a move, joining
 * from the tray, leaving to it, moving back), people from the map and from
 * the roster (no example members, no "Add to the team"), renaming and
 * removing a team, Suggest a split and its Undo, sizes, the map note and
 * the warnings, the checklist with its Undo, the AI fallback (nothing
 * written until accepted), the status rules and the cheer, Apply to the
 * team map with one Undo, the decision send, Delete with Undo and focus,
 * and the Markdown export.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/reteaming",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const exported = vi.hoisted(() => ({ markdown: "", filename: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.markdown = markdown;
    exported.filename = filename;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));

import { ReteamingClient } from "@/app/(tools)/reteaming/reteaming-client";
import { buildExample } from "@/app/(tools)/reteaming/example";
import { reteamingToMarkdown } from "@/app/(tools)/reteaming/markdown";
import { validateStart } from "@/app/(tools)/reteaming/start-form";
import { validateDetails } from "@/app/(tools)/reteaming/details-form";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { RETEAMING_ACTIONS } from "@/lib/history/event-actions";
import { EXAMPLE_ON_MAP, addDays, normalizeReteaming } from "@/lib/reteaming/model";
import { patternOf } from "@/lib/reteaming/patterns";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { CAIRO_NEW_YEAR, inZone } from "../utils/in-zone";

beforeAll(async () => {
  await loadSendToMenuItems();
});

const ws = () => useWorkspaceStore.getState();
const rows = () => ws().reteamings ?? [];
const byId = (id: string) => normalizeReteaming(rows().find((r) => r.id === id))!;
const TODAY = todayLocalISO();
const AT = "2026-11-20T09:00:00.000Z";

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

const change = (over: Partial<Reteaming> = {}): Reteaming => ({
  id: "reteam_1",
  title: "Payments splits",
  pattern: "grow-and-split",
  status: "planned",
  date: addDays(TODAY, 20),
  teams: ["Payments", "Cards", "Refunds"],
  people: [
    { id: "p1", label: "Ana", from: "Payments", to: "Payments", role: "Developer" },
    { id: "p2", label: "Sam", from: "Payments", to: "Payments", role: "Tester" },
    { id: "p3", label: "Lea", from: "Payments", to: "Payments", role: "Developer" },
    { id: "p4", label: "Kim", from: "Payments", to: "Payments", role: "Tester" },
  ],
  checklist: [{ id: "c1", text: "Agree what each new team will own", when: "before" }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const team = (over: Partial<OrgTeam> & Pick<OrgTeam, "id" | "name">): OrgTeam => ({
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const seed = (...reteamings: Reteaming[]) => useWorkspaceStore.setState({ reteamings });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <ReteamingClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const openMenu = (name: string | RegExp) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });
const moveTo = (person: string, cell: string) => {
  openMenu(`Move to…: ${person}`);
  fireEvent.click(screen.getByRole("menuitem", { name: cell }));
};
const actions = (name: string) => logs.filter((l) => l.action === name);

beforeAll(() => {
  // jsdom has no ResizeObserver; the menus' popper measures with one. Set
  // once, not stubbed: unstubbing would also drop test/setup's matchMedia.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  logs.length = 0;
  cheers.length = 0;
  exported.markdown = "";
  toastSpy.mockClear();
  window.history.replaceState(null, "", "/reteaming");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    reteamings: [],
    orgTeams: [],
    teamMembers: [],
    decisions: [],
    sprints: [],
    stories: [],
    capacityPlans: [],
  });
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the empty state and the example", () => {
  it("offers the five patterns and the example; Clear example has Undo and logs nothing", async () => {
    renderPage();
    expect(
      screen.getByText("No team change planned. Pick a pattern below, or load an example.")
    ).toBeInTheDocument();
    for (const name of ["One by one", "Grow and split", "Isolation", "Merging", "Switching"]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    // The example loads on click.
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(
      screen.getByRole("heading", { name: "Split Payments into Cards and Refunds" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(rows()).toEqual([]);
    undo("Cleared the example");
    expect(rows()).toHaveLength(2);
    expect(logs).toEqual([]);
  });

  it("shows the example's check-in due, and never sends or applies it", () => {
    seed(...buildExample(TODAY));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Ana joins Checkout/ }));
    expect(screen.getByText("Check-in due")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Send to…/ })).toBeDisabled();
    expect(screen.getByText("Example changes aren't sent anywhere.")).toBeInTheDocument();
    // Already applied in the example: it says so.
    expect(screen.getByText(/^Applied to the team map on/)).toBeInTheDocument();
  });

  it("says the day it was applied on the reader's clock", async () => {
    await inZone("Africa/Cairo", () => {
      seed(change({ status: "done", date: "2027-01-01", appliedAt: CAIRO_NEW_YEAR }));
      renderPage();
      expect(screen.getByText("Applied to the team map on 1 Jan 2027.")).toBeInTheDocument();
    });
  });

  it("builds a split the page can suggest, half its checklist done", () => {
    const [split] = buildExample(TODAY);
    expect(split.people.filter((p) => p.to !== p.from)).toHaveLength(4);
    expect(split.checklist.filter((c) => c.done)).toHaveLength(
      Math.floor(patternOf("grow-and-split").lines.length / 2)
    );
    expect(split.people.every((p) => p.id.startsWith("example-"))).toBe(true);
  });
});

describe("starting a change", () => {
  it("needs a pattern, a title and a team", () => {
    expect(validateStart({ pattern: "", title: "", why: "", date: "", teams: [] })).toEqual({
      ok: false,
      errors: {
        pattern: "Pick a pattern.",
        title: "Give the change a title, such as “Payments splits in two”.",
        teams: "Add at least one team the change is about.",
      },
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Start planning" }));
    expect(screen.getByText("Pick a pattern.")).toBeInTheDocument();
    expect(rows()).toEqual([]);
  });

  it("starts with a team typed but not added yet", () => {
    useWorkspaceStore.setState({ orgTeams: [team({ id: "orgteam_1", name: "Payments" })] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Grow and split/ }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Payments grows" } });
    fireEvent.click(screen.getByRole("button", { name: "Payments" }));
    fireEvent.change(screen.getByLabelText("Another team"), { target: { value: " Cards " } });
    fireEvent.click(screen.getByRole("button", { name: "Start planning" }));
    expect(rows()).toMatchObject([{ teams: ["Payments", "Cards"] }]);
  });

  it("starts with the pattern's checklist, from a known team and a typed one", () => {
    useWorkspaceStore.setState({ orgTeams: [team({ id: "orgteam_1", name: "Payments" })] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Grow and split/ }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Payments grows" } });
    fireEvent.click(screen.getByRole("button", { name: "Payments" }));
    fireEvent.change(screen.getByLabelText("Another team"), { target: { value: "Cards" } });
    fireEvent.click(screen.getByRole("button", { name: "Add the team" }));
    fireEvent.click(screen.getByRole("button", { name: "Start planning" }));
    const [r] = rows();
    expect(r).toMatchObject({
      title: "Payments grows",
      status: "idea",
      teams: ["Payments", "Cards"],
    });
    expect(r.checklist.map((c) => c.text)).toEqual(
      patternOf("grow-and-split").lines.map((l) => l.text)
    );
    expect(actions(RETEAMING_ACTIONS.RETEAMING_CREATED)).toEqual([
      { action: "reteaming_created", payload: { pattern: "grow-and-split" } },
    ]);
  });

  it("starts from a map team with ?team=, and opens a change with ?reteaming=", async () => {
    useWorkspaceStore.setState({ orgTeams: [team({ id: "orgteam_1", name: "Checkout" })] });
    seed(change(), change({ id: "reteam_2", title: "Second", updatedAt: "2026-11-01T00:00:00Z" }));
    window.history.replaceState(null, "", "/reteaming?team=orgteam_1");
    renderPage();
    expect(
      await screen.findByRole("button", { name: "Checkout", pressed: true })
    ).toBeInTheDocument();
    expect(window.location.search).toBe("");
    cleanup();
    window.history.replaceState(null, "", "/reteaming?reteaming=reteam_2");
    renderPage();
    expect(await screen.findByRole("heading", { name: "Second" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});

describe("the people board", () => {
  it("moves a person, logs the people, and moving back undoes the move", () => {
    seed(change());
    renderPage();
    moveTo("Ana", "Cards");
    expect(byId("reteam_1").people[0]).toMatchObject({ from: "Payments", to: "Cards" });
    expect(actions(RETEAMING_ACTIONS.PEOPLE_SET).at(-1)?.payload).toEqual({
      people: 4,
      moves: 1,
    });
    moveTo("Ana", "Payments");
    expect(byId("reteam_1").people[0]).toMatchObject({ from: "Payments", to: "Payments" });
    expect(actions(RETEAMING_ACTIONS.PEOPLE_SET).at(-1)?.payload?.moves).toBe(0);
  });

  it("adds someone joining from the tray, and someone leaving goes to it", () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Bo" },
        { id: exampleId("m2"), name: "Example Person" },
      ],
    });
    seed(change());
    renderPage();
    const options = Array.from(document.querySelectorAll("datalist option")).map(
      (o) => (o as HTMLOptionElement).value
    );
    expect(options).toContain("Bo");
    expect(options).not.toContain("Example Person");
    fireEvent.change(screen.getByLabelText("Person"), { target: { value: "Bo" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a person" }));
    expect(screen.queryByRole("button", { name: /Add to the team/ })).toBeNull();
    expect(byId("reteam_1").people.at(-1)).toMatchObject({ label: "Bo" });
    expect(byId("reteam_1").people.at(-1)?.to).toBeUndefined();
    moveTo("Bo", "Refunds");
    expect(byId("reteam_1").people.at(-1)).toMatchObject({ label: "Bo", to: "Refunds" });
    moveTo("Kim", "Not in these teams");
    expect(byId("reteam_1").people[3].to).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Person"), { target: { value: "ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a person" }));
    expect(screen.getByText("ana is already on the board.")).toBeInTheDocument();
  });

  it("adds the people from the map, and says so when there's nobody to add", () => {
    useWorkspaceStore.setState({
      orgTeams: [team({ id: "orgteam_1", name: "Cards", members: ["Zoe", "Yan"] })],
    });
    seed(change());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add the people from the map" }));
    expect(byId("reteam_1").people.slice(4)).toEqual([
      expect.objectContaining({ label: "Zoe", from: "Cards", to: "Cards" }),
      expect.objectContaining({ label: "Yan", from: "Cards", to: "Cards" }),
    ]);
    expect(screen.getByRole("button", { name: "Add the people from the map" })).toBeDisabled();
    undo("Added 2 people from the team map");
    expect(byId("reteam_1").people).toHaveLength(4);
  });

  it("says when a name from the map was cut, or didn't fit", () => {
    const full = Array.from({ length: 58 }, (_, i) => ({ id: `q${i}`, label: `Q${i}` }));
    useWorkspaceStore.setState({
      orgTeams: [team({ id: "orgteam_1", name: "Cards", members: ["x".repeat(70), "Yan", "Bo"] })],
    });
    seed(change({ people: full }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add the people from the map" }));
    expect(
      byId("reteam_1")
        .people.slice(58)
        .map((p) => p.label)
    ).toEqual(["x".repeat(60), "Yan"]);
    expect(
      screen.getByText(
        "1 person didn't fit: a change lists 60 people at most. 1 name was cut to 60 characters."
      )
    ).toBeInTheDocument();
    undo("Added 2 people from the team map");
    expect(byId("reteam_1").people).toHaveLength(58);
    // A typed name is turned down instead: there is time to shorten it.
    fireEvent.change(screen.getByLabelText("Person"), { target: { value: "y".repeat(61) } });
    fireEvent.click(screen.getByRole("button", { name: "Add a person" }));
    expect(screen.getByText("Keep the name to 60 characters.")).toBeInTheDocument();
    expect(byId("reteam_1").people).toHaveLength(58);
  });

  it("says whether the team changed in the one sprint it can compare", () => {
    // It read "changed in 1 of the last 1 finished sprint".
    const sprint = (n: number) => ({
      id: `s${n}`,
      name: `Sprint ${n}`,
      startDate: `2026-0${n}-01`,
      endDate: `2026-0${n}-14`,
      pointsPlanned: 0,
      pointsCompleted: 0,
      status: "completed" as const,
    });
    const story = (id: string, sprintId: string, owner: string) => ({
      id,
      title: id,
      status: "done" as const,
      sprintId,
      owner,
    });
    useWorkspaceStore.setState({
      sprints: [sprint(1), sprint(2)],
      stories: [story("a", "s1", "Ana"), story("b", "s2", "Bo")],
    });
    seed(change({ status: "done", date: addDays(TODAY, -40) }));
    renderPage();
    expect(screen.getByText("Your team changed in the last finished sprint.")).toBeInTheDocument();
  });

  it("renames a team with its people in one write, with Undo, and removes a team with Undo", () => {
    seed(change({ people: [{ id: "p1", label: "Ana", from: "Payments", to: "Cards" }] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Rename Cards" }));
    const field = screen.getByLabelText("New name for Cards");
    fireEvent.change(field, { target: { value: "Card payments" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(byId("reteam_1").teams).toEqual(["Payments", "Card payments", "Refunds"]);
    expect(byId("reteam_1").people[0].to).toBe("Card payments");
    undo("Renamed “Cards”");
    expect(byId("reteam_1").people[0].to).toBe("Cards");
    fireEvent.click(screen.getByRole("button", { name: "Remove Cards" }));
    expect(byId("reteam_1").teams).toEqual(["Payments", "Refunds"]);
    expect(byId("reteam_1").people[0].to).toBeUndefined();
    undo("Removed the team “Cards”");
    expect(byId("reteam_1").teams).toEqual(["Payments", "Cards", "Refunds"]);
  });

  it("renames the team it opened on when another tab takes a team off above it", () => {
    seed(change());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Rename Cards" }));
    const field = screen.getByLabelText("New name for Cards");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "Card payments" } });
    act(() => seed(change({ teams: ["Cards", "Refunds"], people: [] })));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(byId("reteam_1").teams).toEqual(["Card payments", "Refunds"]);
    expect(screen.getByRole("button", { name: "Rename Card payments" })).toHaveFocus();
    // Escape goes back to the button too, not to Remove, which takes its place.
    fireEvent.click(screen.getByRole("button", { name: "Rename Refunds" }));
    fireEvent.keyDown(screen.getByLabelText("New name for Refunds"), { key: "Escape" });
    expect(screen.getByRole("button", { name: "Rename Refunds" })).toHaveFocus();
  });

  it("suggests a split over the two empty teams, balanced, with Undo", async () => {
    seed(change());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Suggest a split" }));
    await waitFor(() =>
      expect(byId("reteam_1").people.every((p) => p.to === "Cards" || p.to === "Refunds")).toBe(
        true
      )
    );
    const to = byId("reteam_1").people.map((p) => p.to);
    expect(to.filter((t) => t === "Cards")).toHaveLength(2);
    expect(actions(RETEAMING_ACTIONS.SPLIT_SUGGESTED)).toEqual([
      { action: "split_suggested", payload: { people: 4 } },
    ]);
    undo("Split Payments into Cards and Refunds");
    expect(byId("reteam_1").people.every((p) => p.to === "Payments")).toBe(true);
  });

  it("shows the sizes before and after, the map note and the warnings", () => {
    useWorkspaceStore.setState({
      orgTeams: [
        team({ id: "orgteam_1", name: "Payments", members: ["A", "B", "C", "D", "E", "F"] }),
      ],
    });
    seed(
      change({
        people: [
          { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
          { id: "p2", label: "Sam", from: "Payments", to: "Cards" },
          { id: "p3", label: "Lea", from: "Payments", to: "Payments" },
        ],
      })
    );
    renderPage();
    const table = screen.getByRole("table", { name: "Team sizes" });
    expect(within(table).getByRole("row", { name: /Payments 3 1/ })).toBeInTheDocument();
    expect(
      screen.getByText("The map says Payments has 6 people; 3 are listed here.")
    ).toBeInTheDocument();
    expect(screen.getByText("Payments loses 2 of its 3 people.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Cards isn't on the team map. It will be added to the map when you apply the change."
      )
    ).toBeInTheDocument();
  });
});

describe("the checklist", () => {
  it("adds the pattern's lines with Undo, and ticks a line", () => {
    seed(change());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add the pattern's lines" }));
    const added = patternOf("grow-and-split").lines.length - 1 + 4;
    expect(byId("reteam_1").checklist).toHaveLength(1 + added);
    expect(actions(RETEAMING_ACTIONS.CHECKLIST_DRAFTED)).toEqual([
      {
        action: "checklist_drafted",
        payload: { source: "pattern", count: added },
      },
    ]);
    undo(`Added ${added} lines to the checklist`);
    expect(byId("reteam_1").checklist).toHaveLength(1);
    const tick = screen.getByLabelText("Agree what each new team will own");
    // The tick sits inside its words' label, a 44 px target on touch.
    expect(tick.closest("label")).toHaveClass("min-h-11", "pointer-fine:min-h-0");
    fireEvent.click(tick);
    expect(byId("reteam_1").checklist[0].done).toBe(true);
    expect(actions(RETEAMING_ACTIONS.CHECK_TOGGLED).at(-1)?.payload).toEqual({
      done: true,
    });
  });

  it("removes a line with Undo, and focus goes to the new line's field when it empties", async () => {
    seed(change());
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "Remove “Agree what each new team will own”" })
    );
    expect(byId("reteam_1").checklist).toEqual([]);
    await waitFor(() => expect(screen.getByLabelText("New line")).toHaveFocus());
    undo("Removed “Agree what each new team will own”");
    expect(byId("reteam_1").checklist).toHaveLength(1);
  });

  it("takes back only its own line removal: a line ticked since stays ticked, an earlier removal stays", () => {
    seed(
      change({
        checklist: [
          { id: "c1", text: "Agree what each new team will own", when: "before" },
          { id: "c2", text: "Move the board", when: "before" },
          { id: "c3", text: "Book the kick-off", when: "after" },
        ],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove “Move the board”" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Remove “Agree what each new team will own”" })
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Book the kick-off/ }));
    expect(byId("reteam_1").checklist).toEqual([
      { id: "c3", text: "Book the kick-off", when: "after", done: true },
    ]);
    undo("Removed “Agree what each new team will own”");
    expect(byId("reteam_1").checklist).toEqual([
      { id: "c1", text: "Agree what each new team will own", when: "before" },
      { id: "c3", text: "Book the kick-off", when: "after", done: true },
    ]);
    expect(toastSpy.error).not.toHaveBeenCalled();
  });

  it("saves a line's owner once when the field is left or on Enter, keeping a space as it's typed", () => {
    seed(change());
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "Edit “Agree what each new team will own”" })
    );
    const owner = screen.getByLabelText("Owner");
    for (const typed of ["S", "Sa", "Sam", "Sam ", "Sam L", "Sam Lee"]) {
      fireEvent.change(owner, { target: { value: typed } });
    }
    // A draft while it's typed: the space stays, and nothing is written or logged yet.
    expect(owner).toHaveValue("Sam Lee");
    expect(byId("reteam_1").checklist[0].owner).toBeUndefined();
    expect(actions(RETEAMING_ACTIONS.RETEAMING_UPDATED)).toEqual([]);
    fireEvent.blur(owner);
    expect(byId("reteam_1").checklist[0].owner).toBe("Sam Lee");
    expect(actions(RETEAMING_ACTIONS.RETEAMING_UPDATED)).toEqual([
      { action: "reteaming_updated", payload: { pattern: "grow-and-split" } },
    ]);
    // Leaving it unchanged writes nothing; Enter saves; Escape puts the saved name back.
    fireEvent.change(owner, { target: { value: "Sam Lee " } });
    fireEvent.blur(owner);
    expect(actions(RETEAMING_ACTIONS.RETEAMING_UPDATED)).toHaveLength(1);
    fireEvent.change(owner, { target: { value: "Kim" } });
    fireEvent.keyDown(owner, { key: "Enter" });
    expect(byId("reteam_1").checklist[0].owner).toBe("Kim");
    expect(actions(RETEAMING_ACTIONS.RETEAMING_UPDATED)).toHaveLength(2);
    fireEvent.change(owner, { target: { value: "Lea" } });
    fireEvent.keyDown(owner, { key: "Escape" });
    expect(owner).toHaveValue("Kim");
    fireEvent.blur(owner);
    expect(byId("reteam_1").checklist[0].owner).toBe("Kim");
    expect(actions(RETEAMING_ACTIONS.RETEAMING_UPDATED)).toHaveLength(2);
  });

  it("saves a line's due day once it's whole: a year typed in part or an emptied part changes nothing", () => {
    seed(
      change({ checklist: [{ id: "c1", text: "Book a room", when: "before", due: "2027-03-10" }] })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit “Book a room”" }));
    const due = screen.getByLabelText("Due");
    fireEvent.change(due, { target: { value: "" } });
    fireEvent.change(due, { target: { value: "0202-03-10" } });
    expect(byId("reteam_1").checklist[0].due).toBe("2027-03-10");
    fireEvent.blur(due);
    expect(byId("reteam_1").checklist[0].due).toBe("2027-03-10");
    expect(screen.getByRole("alert")).toHaveTextContent("Check the year.");
    fireEvent.change(due, { target: { value: "2028-03-10" } });
    fireEvent.blur(due);
    expect(byId("reteam_1").checklist[0].due).toBe("2028-03-10");
  });

  it("suggests lines without AI, writing nothing until one is accepted", async () => {
    seed(change());
    renderPage();
    expect(screen.queryByText(/Ask Amr sends the change's title/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Suggest lines without AI" }));
    const list = await screen.findByRole("region", { name: "Lines for the checklist" });
    expect(
      within(list).getByText("Suggested without AI. Check before you add.")
    ).toBeInTheDocument();
    // Nothing is written until a line is accepted, and lines already there aren't offered.
    expect(byId("reteam_1").checklist).toHaveLength(1);
    expect(
      within(list).queryByRole("button", { name: "Add: Agree what each new team will own" })
    ).toBeNull();
    fireEvent.click(
      within(list).getByRole("button", {
        name: "Add: Decide who goes where together with the people involved",
      })
    );
    expect(byId("reteam_1").checklist).toHaveLength(2);
    expect(actions(RETEAMING_ACTIONS.CHECKLIST_DRAFTED).at(-1)?.payload).toMatchObject({
      source: "pattern",
      count: 1,
    });
  });
});

describe("the status, the map and the decision", () => {
  it("marks it done, dated today, and cheers in the same tick", () => {
    seed(change());
    renderPage();
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "done" } });
    expect(byId("reteam_1")).toMatchObject({
      status: "done",
      date: TODAY,
      checkInOn: addDays(TODAY, 28),
    });
    expect(logs.map((l) => l.action)).toEqual(["status_set", "reteaming_done"]);
    expect(logs[1].payload).toEqual({
      pattern: "grow-and-split",
      moved: 0,
    });
    expect(cheers).toEqual([["reteaming", "done"]]);
  });

  // Finding 208: each arrow key press on the closed box is a change of status.
  it("keeps the planned day and check-in when the status passes through done", () => {
    seed(change());
    renderPage();
    const status = screen.getByLabelText("Status");
    fireEvent.change(status, { target: { value: "done" } });
    fireEvent.change(status, { target: { value: "dropped" } });
    fireEvent.change(status, { target: { value: "planned" } });
    const { updatedAt: _now, ...rest } = byId("reteam_1");
    void _now;
    const { updatedAt: _was, ...before } = change();
    void _was;
    expect(rest).toEqual(before);
  });

  // The other way round: leaving done puts the plan back, so a key pressed by
  // mistake on a done change moved the day it happened to today.
  it("finds the day it happened, its check-in and the map stamp when done is left and picked again", () => {
    const day = addDays(TODAY, -5);
    const done = change({
      status: "done",
      date: day,
      dayMoved: { from: addDays(TODAY, -1), to: day },
      checkInOn: addDays(day, 28),
      appliedAt: AT,
    });
    seed(done);
    renderPage();
    const status = screen.getByLabelText("Status");
    fireEvent.change(status, { target: { value: "dropped" } });
    expect(byId("reteam_1")).toMatchObject({ status: "dropped", date: addDays(TODAY, -1) });
    fireEvent.change(status, { target: { value: "done" } });
    expect({ ...byId("reteam_1"), updatedAt: AT }).toEqual(done);
    // Planned for another day in between, it's done on that one, and can be applied again.
    fireEvent.change(status, { target: { value: "planned" } });
    act(() => seed({ ...rows()[0], date: addDays(TODAY, -3) }));
    fireEvent.change(status, { target: { value: "done" } });
    expect(byId("reteam_1")).toMatchObject({ date: addDays(TODAY, -3) });
    expect(byId("reteam_1").appliedAt).toBeUndefined();
  });

  it("doesn't bring back a map stamp its Undo took off while the status was away", async () => {
    const teams = [team({ id: "orgteam_1", name: "Payments", size: 6 })];
    useWorkspaceStore.setState({ orgTeams: teams });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [{ id: "p1", label: "Omar", to: "Payments" }],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to the team map" }));
    const status = screen.getByLabelText("Status");
    fireEvent.change(status, { target: { value: "dropped" } });
    fireEvent.change(status, { target: { value: "done" } });
    // Not offered a second time, which would count Omar twice.
    expect(screen.queryByRole("button", { name: "Apply to the team map" })).toBeNull();
    fireEvent.change(status, { target: { value: "dropped" } });
    undo("Applied the change to the team map");
    expect(ws().orgTeams).toEqual(teams);
    fireEvent.change(status, { target: { value: "done" } });
    expect(byId("reteam_1").appliedAt).toBeUndefined();
  });

  it("applies a done change to the team map, and one Undo puts every team back", async () => {
    useWorkspaceStore.setState({
      orgTeams: [team({ id: "orgteam_1", name: "Payments", members: ["Ana", "Sam"] })],
    });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [
          { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
          { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
        ],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    // It asks first, listing the moves (T164).
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to the team map" }));
    // Apply is gone once applied: focus lands on its section, not the page (review).
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Apply to the team map" })).toHaveFocus()
    );
    const teams = ws().orgTeams ?? [];
    expect(teams.map((t) => [t.name, t.members])).toEqual([
      ["Payments", ["Sam"]],
      ["Cards", ["Ana"]],
    ]);
    expect(byId("reteam_1").appliedAt).toBeDefined();
    expect(actions(RETEAMING_ACTIONS.MAP_APPLIED)).toEqual([
      { action: "map_applied", payload: { teams: 2 } },
    ]);
    undo("Applied the change to the team map");
    expect((ws().orgTeams ?? []).map((t) => [t.name, t.members])).toEqual([
      ["Payments", ["Ana", "Sam"]],
    ]);
    expect(byId("reteam_1").appliedAt).toBeUndefined();
  });

  it("puts back the moves only: a member added, a type chosen and a person moved since stay", async () => {
    useWorkspaceStore.setState({
      orgTeams: [
        team({ id: "orgteam_1", name: "Payments", members: ["Ana", "Sam", "Lea"] }),
        team({ id: "orgteam_2", name: "Mobile", members: ["Kim"] }),
      ],
    });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [
          { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
          { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
          { id: "p3", label: "Lea", from: "Payments", to: "Cards" },
        ],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to the team map" }));
    // In the seconds after: Payments gets Omar and a type, and Lea goes on to Mobile.
    const named = (name: string) => (ws().orgTeams ?? []).find((t) => t.name === name)!;
    act(() => {
      ws().upsertOrgTeam({
        ...named("Payments"),
        type: "platform",
        members: [...(named("Payments").members ?? []), "Omar"],
      });
      ws().upsertOrgTeam({ ...named("Cards"), members: ["Ana"] });
      ws().upsertOrgTeam({ ...named("Mobile"), members: ["Kim", "Lea"] });
    });
    undo("Applied the change to the team map");
    expect(named("Payments").type).toBe("platform");
    expect([...(named("Payments").members ?? [])].sort()).toEqual(["Ana", "Omar", "Sam"]);
    expect(named("Mobile").members).toEqual(["Kim", "Lea"]);
    // Ana is back in Payments, so in one team only.
    expect((ws().orgTeams ?? []).filter((t) => t.members?.includes("Ana"))).toHaveLength(1);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe(
      "Undone, but for the teams and people changed again since."
    );
  });

  it("keeps everyone on the map when the team they came from was deleted since", async () => {
    useWorkspaceStore.setState({
      orgTeams: [
        team({ id: "orgteam_1", name: "Payments", members: ["Ana", "Sam"] }),
        team({ id: "orgteam_2", name: "Mobile", members: ["Kim", "Lea"] }),
      ],
    });
    seed(
      change({
        status: "done",
        date: TODAY,
        teams: ["Payments", "Mobile", "Wallet"],
        people: [
          { id: "p1", label: "Ana", from: "Payments", to: "Wallet" },
          { id: "p2", label: "Sam", from: "Payments", to: "Mobile" },
          { id: "p3", label: "Lea", from: "Mobile", to: "Wallet" },
          { id: "p4", label: "Omar", to: "Mobile" },
        ],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to the team map" }));
    // Payments is empty now, so it is deleted on Team Types.
    act(() => ws().removeOrgTeam("orgteam_1"));
    undo("Applied the change to the team map");
    expect((ws().orgTeams ?? []).map((t) => [t.name, t.members])).toEqual([
      ["Mobile", ["Kim", "Lea", "Sam"]],
      ["Wallet", ["Ana"]],
    ]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe(
      "Undone, but for the teams and people changed again since."
    );
  });

  it("doesn't put someone taken off the map since back on it", async () => {
    useWorkspaceStore.setState({
      orgTeams: [team({ id: "orgteam_1", name: "Payments", members: ["Ana", "Sam", "Lea"] })],
    });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [
          { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
          { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
          { id: "p3", label: "Lea", from: "Payments", to: "Cards" },
        ],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to the team map" }));
    const named = (name: string) => (ws().orgTeams ?? []).find((t) => t.name === name);
    // Lea left the company: she is taken off Cards on Team Types.
    act(() => ws().upsertOrgTeam({ ...named("Cards")!, members: ["Ana"] }));
    undo("Applied the change to the team map");
    expect(named("Payments")?.members).toEqual(["Ana", "Sam"]);
    expect((ws().orgTeams ?? []).flatMap((t) => t.members ?? [])).not.toContain("Lea");
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe(
      "Undone, but for the teams and people changed again since."
    );
  });

  it("puts back the people of a team that was deleted since, who are on no team now", async () => {
    useWorkspaceStore.setState({
      orgTeams: [team({ id: "orgteam_1", name: "Payments", members: ["Ana", "Sam"] })],
    });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [
          { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
          { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
        ],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to the team map" }));
    const cards = (ws().orgTeams ?? []).find((t) => t.name === "Cards")!;
    act(() => ws().removeOrgTeam(cards.id));
    undo("Applied the change to the team map");
    expect((ws().orgTeams ?? []).map((t) => [t.name, t.members])).toEqual([
      ["Payments", ["Ana", "Sam"]],
    ]);
  });

  // T164: Apply changed the team map in one click, without showing the moves first.
  it("lists the moves before applying, and Cancel changes nothing", async () => {
    const teams = [team({ id: "orgteam_1", name: "Payments", members: ["Ana", "Sam", "Kim"] })];
    useWorkspaceStore.setState({ orgTeams: teams });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [
          { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
          { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
          { id: "p3", label: "Kim", from: "Payments", to: "Refunds" },
        ],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    expect(dialog).toHaveTextContent(
      "Ana: Payments → Cards; Kim: Payments → Refunds. Undo puts every team back."
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(ws().orgTeams).toEqual(teams);
    expect(byId("reteam_1").appliedAt).toBeUndefined();
    expect(actions(RETEAMING_ACTIONS.MAP_APPLIED)).toEqual([]);
    // Focus goes back to Apply, not to the page (review).
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Apply to the team map" })).toHaveFocus()
    );
  });

  // Finding 209: a team counted by size was cut to the one person who moved in.
  it("changes only the size of a team with no names, says so first, and Undo puts it back", async () => {
    const teams = [
      team({ id: "orgteam_1", name: "Payments", size: 6 }),
      team({ id: "orgteam_2", name: "Cards", size: 5 }),
    ];
    useWorkspaceStore.setState({ orgTeams: teams });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [{ id: "p1", label: "Omar", from: "Cards", to: "Payments" }],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apply to the team map" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Apply to the team map?" });
    expect(dialog).toHaveTextContent(
      "Omar: Cards → Payments. The map has no names for some teams, so only their size changes: Payments 6 → 7, Cards 5 → 4. Undo puts every team back."
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply to the team map" }));
    expect((ws().orgTeams ?? []).map((t) => [t.name, t.size, t.members])).toEqual([
      ["Payments", 7, undefined],
      ["Cards", 4, undefined],
    ]);
    undo("Applied the change to the team map");
    expect(ws().orgTeams).toEqual(teams);
  });

  it("can't apply while Team Types' example is on the map, and says why", () => {
    const teams = [
      team({ id: exampleId("t1"), name: "Payments" }),
      team({ id: "orgteam_1", name: "Payments", members: ["Ana", "Sam"] }),
    ];
    useWorkspaceStore.setState({ orgTeams: teams });
    seed(
      change({
        status: "done",
        date: TODAY,
        people: [{ id: "p1", label: "Ana", from: "Payments", to: "Cards" }],
      })
    );
    renderPage();
    const apply = screen.getByRole("button", { name: "Apply to the team map" });
    expect(apply).toBeDisabled();
    expect(screen.getByText(EXAMPLE_ON_MAP)).toBeInTheDocument();
    fireEvent.click(apply);
    expect(ws().orgTeams).toEqual(teams);
    expect(byId("reteam_1").appliedAt).toBeUndefined();
    expect(actions(RETEAMING_ACTIONS.MAP_APPLIED)).toEqual([]);
  });

  it("can't apply a change that isn't done, and says why", () => {
    useWorkspaceStore.setState({ orgTeams: [team({ id: "orgteam_1", name: "Payments" })] });
    seed(change());
    renderPage();
    expect(screen.getByRole("button", { name: "Apply to the team map" })).toBeDisabled();
    expect(screen.getByText("Mark the change as done first.")).toBeInTheDocument();
  });

  it("records the change as a decision with its pattern, and logs the send", async () => {
    seed(change({ why: "Too many for one stand-up." }));
    renderPage();
    openMenu(/^Send to… Payments splits \(Grow and split\)/);
    fireEvent.click(await screen.findByRole("menuitem", { name: /Decision Log/ }));
    const [record] = ws().decisions;
    expect(record).toMatchObject({
      title: "Payments splits (Grow and split)",
      sourceRef: { tool: "reteaming", id: "reteam_1", doc: "reteam_1" },
    });
    expect(byId("reteam_1").sentTo).toEqual([
      expect.objectContaining({ route: "decision", targetId: record.id }),
    ]);
    expect(actions(RETEAMING_ACTIONS.DECISION_SENT)).toEqual([
      { action: "decision_sent", payload: { route: "decision" } },
    ]);
  });

  // Done picked by mistake shows today's day; the way back is the Status box, with the details open.
  it("follows the day and the check-in in open details when the status moves them, but not a box typed in", () => {
    seed(change({ date: addDays(TODAY, 60) }));
    renderPage();
    const status = screen.getByLabelText("Status");
    fireEvent.change(status, { target: { value: "done" } });
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const day = screen.getByLabelText(/^Day/);
    expect(day).toHaveValue(TODAY);
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Payments in two" } });
    fireEvent.change(status, { target: { value: "planned" } });
    expect(day).toHaveValue(addDays(TODAY, 60));
    expect(screen.getByLabelText(/^Check-in day/)).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(byId("reteam_1")).toMatchObject({
      title: "Payments in two",
      date: addDays(TODAY, 60),
    });
    expect(byId("reteam_1").checkInOn).toBeUndefined();
    // A day typed and not saved yet stays.
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const again = screen.getByLabelText(/^Day/);
    fireEvent.change(again, { target: { value: addDays(TODAY, -2) } });
    fireEvent.change(status, { target: { value: "done" } });
    expect(again).toHaveValue(addDays(TODAY, -2));
  });

  it("saves only the details that were changed: a title saved in another tab stays", () => {
    seed(change({ why: "Too big" }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    expect(screen.getByLabelText(/^Title/)).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Room 4" } });
    fireEvent.change(screen.getByLabelText("Why it's happening"), { target: { value: "" } });
    act(() => ws().upsertReteaming({ ...byId("reteam_1"), title: "Payments in two" }));
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(byId("reteam_1")).toMatchObject({ title: "Payments in two", notes: "Room 4" });
    expect(byId("reteam_1").why).toBeUndefined();
    expect(screen.getByRole("button", { name: "Edit details" })).toHaveFocus();
  });

  it("saves a title set back, and notes cleared, after another tab changed them", () => {
    seed(change({ title: "Payments splits" }));
    renderPage();
    const open = () => {
      fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
      act(() =>
        ws().upsertReteaming({ ...byId("reteam_1"), title: "Payments in two", notes: "Room 4" })
      );
      expect(screen.getByLabelText(/^Title/)).toHaveValue("Payments in two");
      expect(screen.getByLabelText("Notes")).toHaveValue("Room 4");
    };
    open();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Payments splits" } });
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(byId("reteam_1").title).toBe("Payments splits");
    expect(byId("reteam_1").notes).toBeUndefined();
    // Left alone, the other tab's words stay.
    open();
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(byId("reteam_1")).toMatchObject({ title: "Payments in two", notes: "Room 4" });
  });

  it("saves a day or check-in put back as it was after the status moved it in the open details", () => {
    seed(change({ date: addDays(TODAY, -5) }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    // Done works out a check-in that wasn't there when the form opened.
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "done" } });
    const checkIn = screen.getByLabelText(/^Check-in day/);
    expect(checkIn).toHaveValue(addDays(TODAY, 23));
    fireEvent.change(checkIn, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(byId("reteam_1").status).toBe("done");
    expect(byId("reteam_1").checkInOn).toBeUndefined();
  });

  it("asks to check a year typed in part", () => {
    const at = { title: "Payments splits", why: "", checkInOn: "", notes: "" };
    expect(validateDetails({ ...at, date: "0202-03-10" }, "planned", TODAY)).toEqual({
      ok: false,
      errors: { date: "Check the year." },
    });
    expect(
      validateStart({
        pattern: "grow-and-split",
        title: "Split",
        why: "",
        date: "0202-03-10",
        teams: ["Payments"],
      })
    ).toEqual({ ok: false, errors: { date: "Check the year." } });
  });

  it("refuses a done change dated after today in its details", () => {
    seed(change({ status: "done", date: TODAY }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    fireEvent.change(screen.getByLabelText(/^Day/), { target: { value: addDays(TODAY, 3) } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(
      screen.getByText("A change that's done can't be dated after today.")
    ).toBeInTheDocument();
    expect(byId("reteam_1").date).toBe(TODAY);
  });
});

describe("delete and export", () => {
  it("deletes with Undo, and focus goes to the next change", async () => {
    seed(change(), change({ id: "reteam_2", title: "Second", updatedAt: "2026-11-01T00:00:00Z" }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete change" }));
    expect(rows().map((r) => r.id)).toEqual(["reteam_2"]);
    expect(actions(RETEAMING_ACTIONS.RETEAMING_REMOVED)).toEqual([
      {
        action: "reteaming_removed",
        payload: { pattern: "grow-and-split" },
      },
    ]);
    await waitFor(() =>
      expect(
        within(screen.getByRole("heading", { name: "Second" })).getByText("Second")
      ).toHaveFocus()
    );
    undo("Deleted “Payments splits”");
    expect(
      rows()
        .map((r) => r.id)
        .sort()
    ).toEqual(["reteam_1", "reteam_2"]);
  });

  it("exports the change shown as Markdown, with who moves, the sizes and the credit", () => {
    seed(
      change({
        people: [{ id: "p1", label: "Ana", from: "Payments", to: "Cards", role: "Developer" }],
        checklist: [{ id: "c1", text: "Tell the team", when: "before", done: true, owner: "Sam" }],
      })
    );
    renderPage();
    expect(exported.filename).toBe("reteaming-payments-splits");
    expect(exported.markdown).toBe(reteamingToMarkdown(byId("reteam_1")));
    expect(exported.markdown).toContain("| Ana | Payments | Cards | Developer |");
    expect(exported.markdown).toContain("| Refunds | 0 | 0 |");
    expect(exported.markdown).toContain("- [x] Before: Tell the team (Sam)");
    expect(exported.markdown).toContain("Dynamic Reteaming");
  });
});
