import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { MeddlersGame } from "@/lib/stores/workspace-types";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { RateLiveProps } from "@/app/(tools)/meddlers/rate-live";

/**
 * Team Structure Game (P3.10): the four people sources (duplicate roles
 * numbered, the labels note shown), placing people on a structure's board
 * (one team each), Spread people evenly (seeded), structures copied and
 * removed with Undo, challenges drawn without repeats, typed and removed,
 * the AI fallback (nothing added until accepted), typed ratings, room
 * ratings (the round's subject snapshotted when the room opens, a removed
 * challenge refusing the save, switching game and New game asking first),
 * the compare and the choice's cheer, Plan the move and Put on the team
 * map with Undo, examples disabled, `?game=`, Delete and the Markdown.
 *
 * The room itself is the vote kit's (tested there): here a stand-in for
 * the page's RateLive drives `onLiveChange`, `endRoomRef` and `onSave`.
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
const big = vi.hoisted(() => ({ now: false }));
vi.mock("@/lib/utils/json-bytes", async (original) => {
  const real = await original<typeof import("@/lib/utils/json-bytes")>();
  return { ...real, jsonBytes: (v: unknown) => (big.now ? Infinity : real.jsonBytes(v)) };
});
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/meddlers",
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
const room = vi.hoisted(() => ({
  props: null as RateLiveProps | null,
  ended: 0,
  saved: undefined as unknown,
}));
vi.mock("@/app/(tools)/meddlers/rate-live", () => ({
  RateLive: (p: RateLiveProps) => {
    room.props = p;
    return (
      <div>
        <p>Round on: {p.questionnaire?.title ?? "nothing"}</p>
        <button
          type="button"
          onClick={() => {
            p.endRoomRef.current = async () => {
              room.ended++;
              p.onLiveChange(null);
            };
            p.onLiveChange({ minN: 3, unsaved: false });
          }}
        >
          Open the stand-in room
        </button>
        {/* The room ending on its own (End room, idle, its limit): its ended panel stays until Close. */}
        <button type="button" onClick={() => p.onRoomEndedChange?.(true)}>
          End the stand-in room
        </button>
        <button type="button" onClick={() => p.onLiveChange({ minN: 3, unsaved: true })}>
          Reveal in the stand-in room
        </button>
      </div>
    );
  },
}));

import { MeddlersClient } from "@/app/(tools)/meddlers/meddlers-client";
import { buildExample } from "@/app/(tools)/meddlers/example";
import { gameToMarkdown } from "@/app/(tools)/meddlers/markdown";
import { MEDDLERS_ACTIONS } from "@/lib/history/event-actions";
import { CHALLENGE_DECK } from "@/lib/meddlers/deck";
import { EXAMPLE_ON_MAP, MEDDLERS_TOO_BIG, normalizeGame } from "@/lib/meddlers/model";
import { COPE_SCALE } from "@/lib/meddlers/rating";
import { MEDDLERS_LABELS_NOTE, MEDDLERS_ROOM_NOTE } from "@/lib/site/org-disclosure";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const rows = () => ws().meddlersGames ?? [];
const byId = (id = "meddlers_1") => normalizeGame(rows().find((g) => g.id === id))!;
const AT = "2026-11-20T09:00:00.000Z";

function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

const P = (n: number) => ({ id: `person-${n}`, label: `Person ${n}` });
const game = (over: Partial<MeddlersGame> = {}): MeddlersGame => ({
  id: "meddlers_1",
  title: "Next year's teams",
  peopleFrom: "placeholders",
  people: [P(1), P(2), P(3), P(4)],
  structures: [
    {
      id: "structure-1",
      name: "Today",
      today: true,
      teams: [
        { id: "team-1", name: "Frontend", people: ["person-1", "person-2"] },
        { id: "team-2", name: "Backend", people: ["person-3", "person-4"] },
      ],
    },
    {
      id: "structure-2",
      name: "By journey",
      teams: [
        { id: "team-1", name: "Browse", people: [] },
        { id: "team-2", name: "Buy", people: [] },
      ],
    },
  ],
  challenges: [
    { id: "challenge-1", text: "A key person leaves." },
    { id: "challenge-2", text: "A bank changes its API." },
  ],
  ratings: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const seed = (...games: MeddlersGame[]) => useWorkspaceStore.setState({ meddlersGames: games });
const actions = (name: string) => logs.filter((l) => l.action === name);
const openMenu = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <MeddlersClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

/** A round's totals for the structures named, as the kit hands them to Save round. */
const result = (challengeId: string, counts: Record<string, number[] | null>): VoteRoundResult => ({
  roundId: "r1",
  tool: "quick-vote",
  questionnaireId: `meddlers:${challengeId}`,
  title: "A challenge",
  scale: COPE_SCALE,
  closedAt: AT,
  minN: 3,
  ballots: 5,
  source: "live",
  questions: Object.entries(counts).map(([id, distribution]) => ({
    id,
    text: "",
    responses: distribution ? distribution.reduce((a, b) => a + b, 0) : 1,
    distribution,
  })),
});

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  logs.length = 0;
  big.now = false;
  cheers.length = 0;
  room.props = null;
  room.ended = 0;
  exported.markdown = "";
  toastSpy.mockClear();
  window.history.replaceState(null, "", "/meddlers");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ meddlersGames: [], teamMembers: [], reteamings: [], orgTeams: [] });
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the empty state and the example", () => {
  it("offers a new game and the example; Clear example has Undo and logs nothing", async () => {
    renderPage();
    expect(
      screen.getByText("No game yet. Start one below with your team, or load an example.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    // The example loads on click.
    expect(await screen.findByRole("heading", { name: "Next year's teams" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(rows()).toEqual([]);
    undo("Cleared the example");
    expect(rows()).toHaveLength(1);
    expect(logs).toEqual([]);
  });

  it("builds placeholder people, two rated structures, and keeps its moves off the map", () => {
    const [ex] = buildExample(todayLocalISO());
    expect(ex.people.map((p) => p.label)).toEqual(
      Array.from({ length: 12 }, (_, i) => `Person ${i + 1}`)
    );
    expect(ex.ratings).toHaveLength(4);
    seed({ ...ex, chosenId: "structure-2" });
    renderPage();
    expect(screen.getByRole("button", { name: "Plan the move" })).toBeDisabled();
    expect(screen.getByText("Example games don't make plans.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Put on the team map" })).toBeDisabled();
  });
});

describe("a new game", () => {
  it("takes the team by role, numbered where shared, with the labels note and no example members", () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Ana", role: "Developer" },
        { id: "m2", name: "Sam", role: "Developer" },
        { id: "m3", name: "Lea", role: "Tester" },
        { id: exampleId("m4"), name: "Example", role: "Designer" },
      ],
    });
    renderPage();
    expect(screen.getByText(MEDDLERS_LABELS_NOTE)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Payments grows" } });
    fireEvent.click(screen.getByRole("button", { name: /^From the team, by role/ }));
    expect(screen.getByText("3 people: Developer 1, Developer 2, Tester")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start the game" }));
    const [g] = rows();
    expect(g).toMatchObject({ title: "Payments grows", peopleFrom: "roles" });
    expect(g.people.map((p) => p.label)).toEqual(["Developer 1", "Developer 2", "Tester"]);
    expect(actions(MEDDLERS_ACTIONS.GAME_CREATED)).toEqual([
      { action: "game_created", payload: { source: "roles", people: 3 } },
    ]);
  });

  it("takes the team by name with their roster ids, typed names, or placeholders, and checks it", () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Ana" },
        { id: "m2", name: "Sam" },
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Start the game" }));
    expect(screen.getByText("Pick where the people come from.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "G" } });
    fireEvent.click(screen.getByRole("button", { name: /^From the team, by name/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start the game" }));
    expect(rows()[0].people).toEqual([
      { id: "person-1", label: "Ana", memberId: "m1" },
      { id: "person-2", label: "Sam", memberId: "m2" },
    ]);
  });

  it("makes placeholders, and refuses fewer than two", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "G" } });
    fireEvent.click(screen.getByRole("button", { name: /^Make placeholders/ }));
    fireEvent.change(screen.getByLabelText("How many people"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Start the game" }));
    expect(screen.getByText("Make 2 to 40 placeholders.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("How many people"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Start the game" }));
    expect(rows()[0].people.map((p) => p.label)).toEqual(["Person 1", "Person 2", "Person 3"]);
  });
});

describe("structures", () => {
  it("places a person in one team at a time, and logs the placing", () => {
    seed(game());
    renderPage();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "By journey" }), { button: 0 });
    openMenu("Move to…: Person 1");
    fireEvent.click(screen.getByRole("menuitem", { name: "Browse" }));
    expect(byId().structures[1].teams[0].people).toEqual(["person-1"]);
    openMenu("Move to…: Person 1");
    fireEvent.click(screen.getByRole("menuitem", { name: "Buy" }));
    expect(byId().structures[1].teams.map((t) => t.people)).toEqual([[], ["person-1"]]);
    expect(actions(MEDDLERS_ACTIONS.PEOPLE_PLACED).at(-1)?.payload).toEqual({
      teams: 2,
      people: 1,
    });
  });

  it("spreads the people not placed evenly, the same way each time, with Undo", async () => {
    seed(game());
    renderPage();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "By journey" }), { button: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Spread people evenly" }));
    await waitFor(() =>
      expect(byId().structures[1].teams.map((t) => t.people.length)).toEqual([2, 2])
    );
    const first = byId().structures[1].teams.map((t) => t.people);
    undo("Spread 4 people over the teams");
    expect(byId().structures[1].teams.map((t) => t.people)).toEqual([[], []]);
    fireEvent.click(screen.getByRole("button", { name: "Spread people evenly" }));
    await waitFor(() => expect(byId().structures[1].teams.map((t) => t.people)).toEqual(first));
  });

  it("adds a structure and its teams, copies one, and removes one with Undo", () => {
    seed(game({ structures: [] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add a structure" }));
    // The first one starts as how it is today.
    expect(screen.getByLabelText("Structure name")).toHaveValue("Today");
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    expect(byId().structures).toEqual([
      { id: "structure-1", name: "Today", today: true, teams: [] },
    ]);
    fireEvent.change(screen.getByLabelText("New team"), { target: { value: "Payments" } });
    fireEvent.click(screen.getByRole("button", { name: "Add the team" }));
    expect(byId().structures[0].teams.map((t) => t.name)).toEqual(["Payments"]);
    fireEvent.click(screen.getByRole("button", { name: "Copy this structure" }));
    expect(byId().structures.map((s) => s.name)).toEqual(["Today", "Today (copy)"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove structure" }));
    expect(byId().structures.map((s) => s.name)).toEqual(["Today"]);
    expect(actions(MEDDLERS_ACTIONS.STRUCTURE_REMOVED).at(-1)?.payload).toEqual({
      structures: 1,
    });
    undo("Removed “Today (copy)”");
    expect(byId().structures).toHaveLength(2);
  });

  it("renames a team, but refuses a name another team in the structure has", () => {
    seed(game());
    renderPage();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "By journey" }), { button: 0 });
    const second = screen.getByLabelText("Team 2's name");
    fireEvent.change(second, { target: { value: "browse" } });
    fireEvent.blur(second);
    expect(screen.getByText("browse is already a team in By journey.")).toBeInTheDocument();
    expect(byId().structures[1].teams.map((t) => t.name)).toEqual(["Browse", "Buy"]);
    expect(second).toHaveValue("Buy");
    fireEvent.change(second, { target: { value: "Checkout" } });
    fireEvent.keyDown(second, { key: "Enter" });
    expect(byId().structures[1].teams.map((t) => t.name)).toEqual(["Browse", "Checkout"]);
    expect(screen.queryByText("browse is already a team in By journey.")).toBeNull();
  });

  it("keeps a team's name and the note being typed, and never writes an old note back", () => {
    seed(game());
    renderPage();
    const note = () => screen.getByLabelText("Note");
    const write = (over: { note?: string; team?: string }) =>
      act(() => {
        const [today, journey] = byId().structures;
        const [first, ...rest] = today.teams;
        ws().upsertMeddlersGame({
          ...byId(),
          structures: [
            {
              ...today,
              ...(over.note ? { note: over.note } : {}),
              teams: [over.team ? { ...first, name: over.team } : first, ...rest],
            },
            journey,
          ],
        });
      });
    write({ note: "Written elsewhere" });
    expect(note()).toHaveValue("Written elsewhere");
    act(() => note().focus());
    act(() => note().blur());
    expect(byId().structures[0].note).toBe("Written elsewhere");

    act(() => note().focus());
    fireEvent.change(note(), { target: { value: "Typed here" } });
    write({ note: "Another one" });
    expect(note()).toHaveValue("Typed here");
    act(() => note().blur());
    expect(byId().structures[0].note).toBe("Typed here");

    const team = screen.getByLabelText("Team 1's name");
    act(() => team.focus());
    fireEvent.change(team, { target: { value: "Shop floor" } });
    write({ team: "Web" });
    expect(team).toHaveValue("Shop floor");
    act(() => team.blur());
    expect(byId().structures[0].teams[0].name).toBe("Shop floor");
  });

  // Finding 212: leaving a box that still held the old name wrote it back.
  it("follows a structure or a team renamed in another tab, and passing the boxes changes nothing", () => {
    seed(game());
    renderPage();
    const structure = screen.getByLabelText("Structure name");
    const first = screen.getByLabelText("Team 1's name");
    const [today, journey] = byId().structures;
    const renamed = {
      ...byId(),
      structures: [
        {
          ...today,
          name: "Right now",
          teams: [{ ...today.teams[0], name: "Web" }, today.teams[1]],
        },
        journey,
      ],
    };
    act(() => ws().upsertMeddlersGame(renamed));
    expect(structure).toHaveValue("Right now");
    expect(first).toHaveValue("Web");
    for (const box of [structure, first]) {
      fireEvent.focus(box);
      fireEvent.blur(box);
    }
    expect(byId().structures).toEqual(renamed.structures);
    // Saving with Enter keeps the focus in the box.
    first.focus();
    fireEvent.change(first, { target: { value: "Shop" } });
    fireEvent.keyDown(first, { key: "Enter" });
    expect(byId().structures[0].teams[0].name).toBe("Shop");
    expect(first).toHaveFocus();
  });
});

describe("challenges and ratings", () => {
  it("draws a challenge without repeats, adds a typed one, and removes one with Undo", async () => {
    seed(game({ challenges: [] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Draw a challenge" }));
    fireEvent.click(screen.getByRole("button", { name: "Draw a challenge" }));
    const drawn = byId().challenges;
    expect(drawn).toHaveLength(2);
    expect(new Set(drawn.map((c) => c.deckId)).size).toBe(2);
    expect(CHALLENGE_DECK.map((c) => c.id)).toEqual(
      expect.arrayContaining(drawn.map((c) => c.deckId))
    );
    fireEvent.change(screen.getByLabelText("Your own challenge"), {
      target: { value: "A big client wants its own version." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add the challenge" }));
    expect(actions(MEDDLERS_ACTIONS.CHALLENGE_ADDED).map((l) => l.payload?.source)).toEqual([
      "deck",
      "deck",
      "typed",
    ]);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Remove the challenge “A big client wants its own version.”",
      })
    );
    expect(byId().challenges).toHaveLength(2);
    // It was last: focus goes to the remove button of the one now last.
    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: /^Remove the challenge “/ }).at(-1)
      ).toHaveFocus()
    );
    undo("Removed “A big client wants its own version.”");
    expect(byId().challenges).toHaveLength(3);
  });

  it("takes back only its own removal: an earlier one stays gone, a later draw stays", () => {
    seed(game());
    renderPage();
    const remove = (text: string) =>
      fireEvent.click(screen.getByRole("button", { name: `Remove the challenge “${text}”` }));
    remove("A key person leaves.");
    fireEvent.click(screen.getByRole("button", { name: "Draw a challenge" }));
    const drawn = byId().challenges[1];
    remove("A bank changes its API.");
    expect(byId().challenges.map((c) => c.text)).toEqual([drawn.text]);
    undo("Removed “A bank changes its API.”");
    // Back at its place; the drawn card stays, and the first removal isn't undone.
    expect(byId().challenges.map((c) => c.text)).toEqual(["A bank changes its API.", drawn.text]);
    expect(toastSpy.error).not.toHaveBeenCalled();
  });

  it("puts a removed person back in their team, keeping a later removal", () => {
    seed(game());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Take Person 1 out of the game" }));
    fireEvent.click(screen.getByRole("button", { name: "Take Person 3 out of the game" }));
    undo("Took Person 1 out of the game");
    const g = byId();
    expect(g.people.map((p) => p.id)).toEqual(["person-1", "person-2", "person-4"]);
    expect(g.structures[0].teams.map((t) => t.people)).toEqual([
      ["person-1", "person-2"],
      ["person-4"],
    ]);
  });

  it("counts only the suggestions that went in once the game is nearly full, and keeps the rest", async () => {
    seed(
      game({
        challenges: Array.from({ length: 15 }, (_, i) => ({
          id: `challenge-${i + 1}`,
          text: `Challenge number ${i + 1}.`,
        })),
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Draw three without AI" }));
    const list = await screen.findByRole("region", { name: "Challenges to try" });
    fireEvent.click(within(list).getByRole("button", { name: "Add all 3" }));
    expect(byId().challenges).toHaveLength(16);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Added a challenge");
    expect(screen.getByText("2 challenges didn't fit or were there already.")).toBeInTheDocument();
    // The two that didn't fit are still offered, never "All added."
    expect(within(list).getAllByRole("button", { name: /^Add: / })).toHaveLength(2);
    expect(within(list).queryByText("All added.")).toBeNull();
  });

  it("keeps the keyboard's place as structures and challenges are added", async () => {
    seed(game({ structures: [], challenges: game().challenges.slice(0, 1) }));
    renderPage();
    const button = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(button("Add a structure"));
    await waitFor(() => expect(screen.getByLabelText("Structure name")).toHaveFocus());
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(button("Add a structure")).toHaveFocus());
    fireEvent.click(button("Add a structure"));
    fireEvent.click(button("Add it"));
    await waitFor(() => expect(screen.getByRole("tab", { name: /^Today/ })).toHaveFocus());
    fireEvent.click(button("Copy this structure"));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Today (copy)" })).toHaveFocus());
    const own = screen.getByLabelText("Your own challenge");
    fireEvent.change(own, { target: { value: "A new law comes in." } });
    fireEvent.click(button("Add the challenge"));
    await waitFor(() => expect(own).toHaveFocus());
  });

  it("says why Undo can't put a challenge back once the game is full, changing nothing", () => {
    seed(game());
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "Remove the challenge “A key person leaves.”" })
    );
    const full = {
      ...byId(),
      challenges: Array.from({ length: 16 }, (_, i) => ({
        id: `challenge-${i + 3}`,
        text: `Challenge number ${i + 3}.`,
      })),
    };
    act(() => seed(full));
    undo("Removed “A key person leaves.”");
    expect(toastSpy.error).toHaveBeenCalledWith(
      "A game holds 16 challenges at most, so this one can't come back."
    );
    expect(byId().challenges).toEqual(full.challenges);
  });

  it("draws three without AI, adding nothing until one is accepted", async () => {
    seed(game());
    renderPage();
    expect(screen.queryByText(/Ask Amr sends the game's title/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Draw three without AI" }));
    const list = await screen.findByRole("region", { name: "Challenges to try" });
    expect(byId().challenges).toHaveLength(2);
    const adds = within(list).getAllByRole("button", { name: /^Add: / });
    expect(adds).toHaveLength(3);
    fireEvent.click(adds[0]);
    expect(byId().challenges).toHaveLength(3);
    expect(actions(MEDDLERS_ACTIONS.CHALLENGES_DRAFTED)).toEqual([
      {
        action: "challenges_drafted",
        payload: { source: "fallback", count: 1 },
      },
    ]);
  });

  it("rates a structure by hand", () => {
    seed(game());
    renderPage();
    const group = screen.getByRole("radiogroup", {
      name: /^Challenge 1: How well does Today cope\?/,
    });
    fireEvent.click(within(group).getByRole("radio", { name: /^4/ }));
    expect(byId().ratings).toEqual([
      { structureId: "structure-1", challengeId: "challenge-1", score: 4, source: "typed" },
    ]);
    expect(actions(MEDDLERS_ACTIONS.STRUCTURE_RATED)).toEqual([
      { action: "structure_rated", payload: { source: "typed" } },
    ]);
  });

  it("shows a room's score between two steps as the chosen one", () => {
    const from = { structureId: "structure-1", challengeId: "challenge-1" };
    seed(game({ ratings: [{ ...from, score: 4.2, source: "room", answers: 9 }] }));
    renderPage();
    const group = screen.getByRole("radiogroup", {
      name: /^Challenge 1: How well does Today cope\?/,
    });
    expect(within(group).getByRole("radio", { checked: true })).toHaveAccessibleName("Custom: 4.2");
  });
});

describe("editing after it is added", () => {
  const button = (name: string | RegExp) => screen.getByRole("button", { name });
  const box = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;

  /** The box a challenge is reworded in (its label, with the required mark). */
  const CHALLENGE_BOX = /^Challenge\W*$/;

  it("edits a game's title and context, writing only what was changed", async () => {
    seed(game({ context: "We doubled." }));
    renderPage();
    fireEvent.click(button("Edit details"));
    expect(box(/^Title/)).toHaveFocus();
    fireEvent.change(box(/^Title/), { target: { value: "  " } });
    fireEvent.click(button("Save details"));
    expect(screen.getByText(/^Give the game a title/)).toBeInTheDocument();
    fireEvent.change(box(/^Title/), { target: { value: "Teams for 2027" } });
    // Another tab writes the context meanwhile: the box follows, and Save keeps it.
    act(() => seed({ ...byId(), context: "We tripled." }));
    expect(box("Context")).toHaveValue("We tripled.");
    fireEvent.submit(box(/^Title/).form!);
    expect(byId()).toMatchObject({ title: "Teams for 2027", context: "We tripled." });
    expect(screen.queryByRole("button", { name: "Save details" })).toBeNull();
    await waitFor(() => expect(button("Edit details")).toHaveFocus());
    // An emptied context goes.
    fireEvent.click(button("Edit details"));
    fireEvent.change(box("Context"), { target: { value: "" } });
    fireEvent.click(button("Save details"));
    expect(byId().context).toBeUndefined();
  });

  it("keeps the details form open with its words when the save is refused", () => {
    seed(game());
    renderPage();
    fireEvent.click(button("Edit details"));
    fireEvent.change(box(/^Title/), { target: { value: "Teams for 2027" } });
    // The game is as big as a synced row can be, whatever made it so.
    big.now = true;
    fireEvent.click(button("Save details"));
    expect(screen.getByText(MEDDLERS_TOO_BIG)).toBeInTheDocument();
    expect(box(/^Title/)).toHaveValue("Teams for 2027");
    expect(byId().title).toBe("Next year's teams");
  });

  it("closes the details form with its game, also when the delete is undone", () => {
    seed(game(), game({ id: "meddlers_2", title: "Other game" }));
    renderPage();
    fireEvent.click(button("Edit details"));
    fireEvent.click(button("Delete game"));
    undo(/^Deleted/);
    expect(screen.getByRole("heading", { name: "Next year's teams" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save details" })).toBeNull();
    expect(button("Edit details")).toBeInTheDocument();
  });

  it("rewords a typed challenge in place, keeping its ratings; a deck card has no Edit", async () => {
    seed(
      game({
        challenges: [
          { id: "challenge-1", text: "A key person leaves." },
          { id: "challenge-2", text: CHALLENGE_DECK[0].text, deckId: CHALLENGE_DECK[0].id },
        ],
        ratings: [
          { structureId: "structure-1", challengeId: "challenge-1", score: 3, source: "typed" },
        ],
      })
    );
    renderPage();
    expect(screen.getAllByRole("button", { name: /^Edit the challenge/ })).toHaveLength(1);
    fireEvent.click(button("Edit the challenge “A key person leaves.”"));
    const words = box(CHALLENGE_BOX);
    expect(words).toHaveFocus();
    fireEvent.change(words, { target: { value: CHALLENGE_DECK[0].text.toUpperCase() } });
    fireEvent.submit(words.form!);
    // One the game has already is refused, and the words stay in the box.
    expect(screen.getByText("That challenge is already in the game.")).toBeInTheDocument();
    expect(words).toHaveValue(CHALLENGE_DECK[0].text.toUpperCase());
    fireEvent.change(words, { target: { value: "Two key people leave." } });
    fireEvent.submit(words.form!);
    expect(byId().challenges[0]).toEqual({ id: "challenge-1", text: "Two key people leave." });
    // In its own direction (globals.css): an Arabic challenge ends in its full stop.
    const row = button("Edit the challenge “Two key people leave.”").closest("li") as HTMLElement;
    expect(within(row).getByText("Two key people leave.")).toHaveClass("whitespace-pre-line");
    expect(byId().ratings).toHaveLength(1);
    await waitFor(() => expect(button("Edit the challenge “Two key people leave.”")).toHaveFocus());
    // Escape leaves it as it was.
    fireEvent.click(button("Edit the challenge “Two key people leave.”"));
    fireEvent.change(box(CHALLENGE_BOX), { target: { value: "x" } });
    fireEvent.keyDown(box(CHALLENGE_BOX), { key: "Escape" });
    expect(byId().challenges[0].text).toBe("Two key people leave.");
  });

  it("leaves the words a live round asks about alone, as its result is saved under them", async () => {
    seed(game());
    renderPage();
    fireEvent.click(button("Edit the challenge “A key person leaves.”"));
    fireEvent.change(box(CHALLENGE_BOX), { target: { value: "Someone leaves." } });
    fireEvent.click(button("Rate on phones"));
    fireEvent.click(await screen.findByRole("button", { name: "Open the stand-in room" }));
    fireEvent.submit(box(CHALLENGE_BOX).form!);
    expect(byId().challenges[0].text).toBe("A key person leaves.");
    expect(box(CHALLENGE_BOX)).toHaveValue("Someone leaves.");
    expect(screen.getByText(/^The round on phones asks about these words/)).toBeInTheDocument();
    fireEvent.keyDown(box(CHALLENGE_BOX), { key: "Escape" });
    expect(button("Edit the challenge “A key person leaves.”")).toBeDisabled();
    expect(button("Edit the challenge “A bank changes its API.”")).toBeEnabled();
  });

  it("keeps a challenge reworded since, and says so, when the adding is undone", async () => {
    seed(game({ challenges: [] }));
    renderPage();
    fireEvent.click(button("Draw three without AI"));
    const list = await screen.findByRole("region", { name: "Challenges to try" });
    fireEvent.click(within(list).getByRole("button", { name: "Add all 3" }));
    const [first] = byId().challenges;
    fireEvent.click(screen.getAllByRole("button", { name: /^Edit the challenge/ })[0]);
    fireEvent.change(box(CHALLENGE_BOX), { target: { value: "In our own words." } });
    fireEvent.submit(box(CHALLENGE_BOX).form!);
    undo("Added 3 challenges");
    expect(byId().challenges).toEqual([{ ...first, text: "In our own words." }]);
    expect(toastSpy).toHaveBeenCalledWith("Kept what was changed on the challenges since.", {
      kind: "warning",
    });
  });
});

describe("rating on phones", () => {
  const openRoom = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Rate on phones" }));
    fireEvent.click(await screen.findByRole("button", { name: "Open the stand-in room" }));
  };

  it("snapshots the round when the room opens, turns the picker off, and saves under it", async () => {
    seed(game());
    renderPage();
    expect(screen.getByText(MEDDLERS_ROOM_NOTE)).toBeInTheDocument();
    await openRoom();
    expect(screen.getByLabelText("Challenge to rate")).toBeDisabled();
    expect(screen.getByText("End the live round to change this.")).toBeInTheDocument();
    expect(screen.getByText("Round on: A key person leaves.")).toBeInTheDocument();
    let saved: false | (() => void) = false;
    act(() => {
      saved = room.props!.onSave(
        result("challenge-1", { "structure-1": [0, 1, 2, 2, 0], "structure-2": null })
      );
    });
    expect(byId().ratings).toEqual([
      {
        structureId: "structure-1",
        challengeId: "challenge-1",
        score: 3.2,
        source: "room",
        answers: 5,
      },
    ]);
    expect(actions(MEDDLERS_ACTIONS.RATINGS_COLLECTED)).toEqual([
      { action: "ratings_collected", payload: { answers: 5 } },
    ]);
    act(() => (saved as () => void)());
    expect(byId().ratings).toEqual([]);
  });

  // Finding 211: Undo restored a copy of the whole game.
  it("takes back only the round's scores on Undo, and never a game deleted since", async () => {
    seed(game());
    renderPage();
    await openRoom();
    const save = () => {
      let undoSave: false | (() => void) = false;
      act(() => {
        undoSave = room.props!.onSave(
          result("challenge-1", { "structure-1": [0, 1, 2, 2, 0], "structure-2": [0, 0, 2, 2, 1] })
        );
      });
      return () => act(() => (undoSave as unknown as () => void)());
    };
    const undoSave = save();
    expect(byId().ratings).toHaveLength(2);
    // Rated by hand while the message is up, and the game renamed in another tab.
    const typed = {
      structureId: "structure-1",
      challengeId: "challenge-2",
      score: 4,
      source: "typed" as const,
    };
    act(() =>
      ws().upsertMeddlersGame({
        ...byId(),
        title: "Renamed",
        ratings: [...byId().ratings, typed],
      })
    );
    undoSave();
    expect(byId()).toMatchObject({ title: "Renamed", ratings: [typed] });
    const undoAgain = save();
    act(() => ws().removeMeddlersGame("meddlers_1"));
    undoAgain();
    expect(rows()).toEqual([]);
  });

  it("keeps the room's questionnaire as snapshotted while a sync rewords or removes its challenge", async () => {
    seed(game());
    renderPage();
    await openRoom();
    const snap = room.props!.questionnaire;
    expect(snap).toMatchObject({ id: "meddlers:challenge-1", title: "A key person leaves." });
    const sync = (g: MeddlersGame[]) => act(() => useWorkspaceStore.setState({ meddlersGames: g }));
    // A sync (or Amr) rewords the round's challenge: the room still asks what it opened with.
    sync([
      game({
        challenges: [
          { id: "challenge-1", text: "Reworded meanwhile." },
          { id: "challenge-2", text: "A bank changes its API." },
        ],
      }),
    ]);
    expect(room.props!.questionnaire).toEqual(snap);
    expect(screen.getByText("Round on: A key person leaves.")).toBeInTheDocument();
    // Then removes it, and a newer game arrives: still the same subject, never nothing.
    sync([
      game({ challenges: [{ id: "challenge-2", text: "A bank changes its API." }] }),
      game({ id: "meddlers_2", title: "Newer game", updatedAt: "2026-12-01T00:00:00.000Z" }),
    ]);
    expect(room.props!.questionnaire).toEqual(snap);
    expect(room.props!.questionnaire?.title).toBe("A key person leaves.");
    expect(screen.getByText("Round on: A key person leaves.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Next year's teams" })).toBeInTheDocument();
  });

  it("refuses the save when the round's challenge was removed meanwhile", async () => {
    seed(game());
    renderPage();
    await openRoom();
    act(() => {
      useWorkspaceStore.setState({
        meddlersGames: [
          game({ challenges: [{ id: "challenge-2", text: "A bank changes its API." }] }),
        ],
      });
    });
    let out: unknown;
    act(() => {
      out = room.props!.onSave(result("challenge-1", { "structure-1": [0, 0, 3, 0, 0] }));
    });
    expect(out).toBe(false);
    expect(
      screen.getByText("That challenge was removed, so the result wasn't saved.")
    ).toBeInTheDocument();
    expect(byId().ratings).toEqual([]);
  });

  it("says the round's challenge was changed when another tab reworded it meanwhile", async () => {
    seed(game());
    renderPage();
    await openRoom();
    const [first, ...rest] = game().challenges;
    act(() => seed(game({ challenges: [{ ...first, text: "Two key people leave." }, ...rest] })));
    let out: unknown;
    act(() => {
      out = room.props!.onSave(result("challenge-1", { "structure-1": [0, 0, 3, 0, 0] }));
    });
    expect(out).toBe(false);
    expect(
      screen.getByText("That challenge was changed in another tab, so the result wasn't saved.")
    ).toBeInTheDocument();
    expect(byId().ratings).toEqual([]);
  });

  it("asks before switching game or removing the round's challenge, and ends the room first", async () => {
    seed(
      game(),
      game({ id: "meddlers_2", title: "Other game", updatedAt: "2026-11-01T00:00:00Z" })
    );
    renderPage();
    await openRoom();
    fireEvent.click(
      screen.getByRole("button", { name: "Remove the challenge “A key person leaves.”" })
    );
    expect(screen.getByRole("dialog", { name: "End the live round?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep the round" }));
    expect(byId().challenges).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /^Other game/ }));
    fireEvent.click(screen.getByRole("button", { name: "End it and switch" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Other game" })).toBeInTheDocument()
    );
    expect(room.ended).toBe(1);
  });

  it("never calls an ended round open: its picker waits for Close, and it asks only about the results", async () => {
    seed(
      game(),
      game({ id: "meddlers_2", title: "Other game", updatedAt: "2026-11-01T00:00:00Z" })
    );
    renderPage();
    await openRoom();
    fireEvent.click(screen.getByRole("button", { name: "Reveal in the stand-in room" }));
    fireEvent.click(screen.getByRole("button", { name: "End the stand-in room" }));
    expect(screen.getByLabelText("Challenge to rate")).toBeDisabled();
    expect(screen.getByText("Close the ended round to change this.")).toBeInTheDocument();
    expect(screen.queryByText("End the live round to change this.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Other game/ }));
    const dialog = screen.getByRole("dialog", { name: "Lose the round's results?" });
    expect(dialog).toHaveTextContent(
      "The rating round on “Next year's teams” has ended, and its results aren't saved. Showing another game loses them."
    );
    expect(dialog).not.toHaveTextContent(/still open|ends it for everyone/);
    expect(within(dialog).getByRole("button", { name: "Switch anyway" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Keep the results" })).toBeInTheDocument();
  });

  it("asks before New game while the room is open", async () => {
    seed(game());
    renderPage();
    await openRoom();
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(screen.getByRole("dialog", { name: "End the live round?" })).toBeInTheDocument();
    expect(screen.getByText(/Starting a new game ends it for everyone in it/)).toBeInTheDocument();
  });
});

describe("choosing and going on", () => {
  const rated = () =>
    game({
      structures: [
        game().structures[0],
        {
          id: "structure-2",
          name: "By journey",
          teams: [
            {
              id: "team-1",
              name: "Browse",
              type: "stream-aligned",
              people: ["person-1", "person-3"],
            },
            { id: "team-2", name: "Buy", people: ["person-2", "person-4"] },
          ],
        },
      ],
      ratings: [
        { structureId: "structure-1", challengeId: "challenge-1", score: 2, source: "typed" },
        { structureId: "structure-2", challengeId: "challenge-1", score: 4, source: "typed" },
      ],
    });

  it("compares the structures and cheers the choice in the same tick", () => {
    seed(rated());
    renderPage();
    expect(screen.getByText(/Mean 4 · lowest 4/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Choose this one: By journey" }));
    expect(byId().chosenId).toBe("structure-2");
    expect(actions(MEDDLERS_ACTIONS.STRUCTURE_CHOSEN)).toEqual([
      { action: "structure_chosen", payload: { teams: 2 } },
    ]);
    expect(cheers).toEqual([["meddlers", "agreed"]]);
  });

  it("moves focus on as Choose, Plan the move and Put on the team map go", async () => {
    seed(rated());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Choose this one: By journey" }));
    await waitFor(() => expect(screen.getByText("Chosen")).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Plan the move" }));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Open the plan in Reteaming" })).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Put on the team map" }));
    await waitFor(() =>
      expect(
        screen.getByText("Every team in this structure is on the team map already.")
      ).toHaveFocus()
    );
  });

  // T165: a mean from one of two challenges read like a full comparison.
  it("marks the comparison incomplete until every structure is rated on every challenge", () => {
    seed(rated());
    renderPage();
    expect(screen.getAllByText(/\(1 of 2 challenges rated\)/)).toHaveLength(2);
    // Both are rated on the same one challenge: the means leave one out, not differ (review).
    const note =
      "The comparison isn't complete: Today and By journey aren't rated on every challenge yet, so the means leave some challenges out.";
    expect(screen.getByText(note)).toBeInTheDocument();
    // The export says it under the Mean row too.
    expect(gameToMarkdown(byId())).toContain(`| Lowest | 2 | 4 |\n\n${note}\n`);
  });

  it("says nothing is missing once every challenge is rated", () => {
    const g = rated();
    seed({
      ...g,
      ratings: [
        ...g.ratings,
        { structureId: "structure-1", challengeId: "challenge-2", score: 3, source: "typed" },
        { structureId: "structure-2", challengeId: "challenge-2", score: 5, source: "typed" },
      ],
    });
    renderPage();
    expect(screen.getAllByText(/\(2 challenges rated\)/)).toHaveLength(2);
    expect(screen.queryByText(/The comparison isn't complete/)).toBeNull();
    expect(gameToMarkdown(byId())).not.toContain("The comparison isn't complete");
  });

  it("plans the move from today's structure, with its labels line and one Undo", () => {
    seed({ ...rated(), chosenId: "structure-2" });
    renderPage();
    expect(
      screen.getByText(
        "4 people have labels, not names. Put their names in before you apply the plan."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Plan the move" }));
    const [plan] = ws().reteamings ?? [];
    expect(plan).toMatchObject({
      title: "Move to By journey",
      status: "idea",
      teams: ["Frontend", "Backend", "Browse", "Buy"],
    });
    expect(byId().reteamingId).toBe(plan.id);
    expect(screen.getByRole("link", { name: "Open the plan in Reteaming" })).toHaveAttribute(
      "href",
      `/reteaming?reteaming=${plan.id}`
    );
    expect(actions(MEDDLERS_ACTIONS.PLAN_CREATED)).toEqual([
      { action: "plan_created", payload: { moves: 4 } },
    ]);
    undo("Planned the move in Reteaming");
    expect(ws().reteamings).toEqual([]);
    expect(byId().reteamingId).toBeUndefined();
  });

  it("offers Plan the move again after choosing another structure; the old plan stays in Reteaming", () => {
    const g = rated();
    seed({
      ...g,
      chosenId: "structure-2",
      structures: [
        ...g.structures,
        {
          id: "structure-3",
          name: "By product",
          teams: [
            { id: "team-1", name: "Cards", people: ["person-1", "person-2"] },
            { id: "team-2", name: "Loans", people: ["person-3", "person-4"] },
          ],
        },
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Plan the move" }));
    const [first] = ws().reteamings ?? [];
    expect(first.title).toBe("Move to By journey");
    expect(screen.getByRole("link", { name: "Open the plan in Reteaming" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Choose this one: By product" }));
    expect(byId().chosenId).toBe("structure-3");
    expect(byId().reteamingId).toBeUndefined();
    expect(
      screen.getByRole("heading", { name: "Plan the move to By product" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open the plan in Reteaming" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Plan the move" }));
    const plans = ws().reteamings ?? [];
    expect(plans.map((r) => r.title).sort()).toEqual(["Move to By journey", "Move to By product"]);
    const second = plans.find((r) => r.title === "Move to By product")!;
    expect(byId().reteamingId).toBe(second.id);
    expect(screen.getByRole("link", { name: "Open the plan in Reteaming" })).toHaveAttribute(
      "href",
      `/reteaming?reteaming=${second.id}`
    );
  });

  it("needs a structure marked as today to plan the move", () => {
    const g = rated();
    seed({
      ...g,
      chosenId: "structure-2",
      structures: [{ ...g.structures[0], today: undefined }, g.structures[1]],
    });
    renderPage();
    expect(screen.getByRole("button", { name: "Plan the move" })).toBeDisabled();
    expect(
      screen.getByText("Mark the structure that's how it is today first.")
    ).toBeInTheDocument();
  });

  it("turns Plan the move off, saying why, when the structure chosen is how it is today", () => {
    seed({ ...rated(), chosenId: "structure-1" });
    renderPage();
    expect(screen.getByRole("button", { name: "Plan the move" })).toBeDisabled();
    expect(
      screen.getByText("The structure chosen is how it is today, so nobody moves.")
    ).toBeInTheDocument();
    expect(ws().reteamings).toEqual([]);
  });

  it("puts the chosen teams on the map with roster names only, with Undo", () => {
    useWorkspaceStore.setState({ teamMembers: [{ id: "m1", name: "Ana Now" }] });
    const g = rated();
    seed({
      ...g,
      peopleFrom: "names",
      people: [{ id: "person-1", label: "Ana", memberId: "m1" }, P(2), P(3), P(4)],
      chosenId: "structure-2",
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Put on the team map" }));
    expect((ws().orgTeams ?? []).map((t) => [t.name, t.type, t.members])).toEqual([
      ["Browse", "stream-aligned", ["Ana Now"]],
      ["Buy", undefined, undefined],
    ]);
    expect(actions(MEDDLERS_ACTIONS.MAP_CREATED)).toEqual([
      { action: "map_created", payload: { teams: 2 } },
    ]);
    undo("Put 2 teams on the team map");
    expect(ws().orgTeams).toEqual([]);
  });

  it("puts nothing on the map while Team Types' example is there, and says why", () => {
    // The example has a "Buy" too: matched against it, the game's Buy would never go on.
    const example = { id: exampleId("t1"), name: "Buy", createdAt: AT, updatedAt: AT };
    useWorkspaceStore.setState({ orgTeams: [example] });
    seed({ ...rated(), chosenId: "structure-2" });
    renderPage();
    const put = screen.getByRole("button", { name: "Put on the team map" });
    expect(put).toBeDisabled();
    expect(screen.getByText(EXAMPLE_ON_MAP)).toBeInTheDocument();
    fireEvent.click(put);
    expect(ws().orgTeams).toEqual([example]);
    expect(actions(MEDDLERS_ACTIONS.MAP_CREATED)).toEqual([]);
    // Once the example is cleared, both of the chosen structure's teams go on.
    act(() => useWorkspaceStore.setState({ orgTeams: [] }));
    expect(
      screen.getByText("Adds 2 teams to Team Types, with their types and the people added by name.")
    ).toBeInTheDocument();
  });

  it("runs the map's own team checks first, adding nothing when a team would lose people", () => {
    // 32 people on the roster, all in one chosen team: the map lists 30 at most.
    const people = Array.from({ length: 32 }, (_, i) => ({
      id: `person-${i + 1}`,
      label: `Member ${i + 1}`,
      memberId: `m${i + 1}`,
    }));
    useWorkspaceStore.setState({
      teamMembers: people.map((p) => ({ id: p.memberId, name: p.label })),
    });
    const g = rated();
    seed({
      ...g,
      peopleFrom: "names",
      people,
      structures: [
        { ...g.structures[0], teams: [{ id: "team-1", name: "Everyone", people: [] }] },
        {
          id: "structure-2",
          name: "By journey",
          teams: [{ id: "team-1", name: "Browse", people: people.map((p) => p.id) }],
        },
      ],
      chosenId: "structure-2",
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Put on the team map" }));
    expect(
      screen.getByText("A team lists 30 people at most. Nothing was added.")
    ).toBeInTheDocument();
    expect(ws().orgTeams).toEqual([]);
    expect(actions(MEDDLERS_ACTIONS.MAP_CREATED)).toEqual([]);
  });

  it("names a roster name twice in one team instead of dropping one", () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m1", name: "Sam" },
        { id: "m2", name: "Sam" },
      ],
    });
    const g = rated();
    seed({
      ...g,
      peopleFrom: "names",
      people: [
        { id: "person-1", label: "Sam", memberId: "m1" },
        { id: "person-2", label: "Sam 2", memberId: "m2" },
        P(3),
        P(4),
      ],
      chosenId: "structure-2",
      structures: [
        g.structures[0],
        {
          id: "structure-2",
          name: "By journey",
          teams: [{ id: "team-1", name: "Browse", people: ["person-1", "person-2"] }],
        },
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Put on the team map" }));
    expect(screen.getByText("Sam is in the team twice. Nothing was added.")).toBeInTheDocument();
    expect(ws().orgTeams).toEqual([]);
  });

  it("turns Put on the team map off once its teams are there, and back on after Undo", () => {
    seed({ ...rated(), chosenId: "structure-2" });
    renderPage();
    const put = () => screen.getByRole("button", { name: "Put on the team map" });
    fireEvent.click(put());
    expect(put()).toBeDisabled();
    expect(
      screen.getByText("Every team in this structure is on the team map already.")
    ).toBeInTheDocument();
    // A second press does nothing: one history event, one Undo toast.
    fireEvent.click(put());
    expect(actions(MEDDLERS_ACTIONS.MAP_CREATED)).toEqual([
      { action: "map_created", payload: { teams: 2 } },
    ]);
    expect(toastSpy.mock.calls.filter((c) => /team map/.test(String(c[0])))).toHaveLength(1);
    expect(ws().orgTeams).toHaveLength(2);
    undo("Put 2 teams on the team map");
    expect(put()).toBeEnabled();
    expect(
      screen.getByText("Adds 2 teams to Team Types, with their types and the people added by name.")
    ).toBeInTheDocument();
  });
});

describe("links, delete and export", () => {
  it("opens a game from ?game=, then drops it", async () => {
    seed(
      game(),
      game({ id: "meddlers_2", title: "Other game", updatedAt: "2026-11-01T00:00:00Z" })
    );
    window.history.replaceState(null, "", "/meddlers?game=meddlers_2");
    renderPage();
    expect(await screen.findByRole("heading", { name: "Other game" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("deletes a game with Undo, and focus goes to the next one", async () => {
    seed(
      game(),
      game({ id: "meddlers_2", title: "Other game", updatedAt: "2026-11-01T00:00:00Z" })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete game" }));
    expect(rows().map((g) => g.id)).toEqual(["meddlers_2"]);
    expect(actions(MEDDLERS_ACTIONS.GAME_REMOVED)).toEqual([
      { action: "game_removed", payload: { structures: 2 } },
    ]);
    await waitFor(() =>
      expect(
        within(screen.getByRole("heading", { name: "Other game" })).getByText("Other game")
      ).toHaveFocus()
    );
    undo("Deleted “Next year's teams”");
    expect(rows()).toHaveLength(2);
  });

  it("exports the game with its challenges table and the credit", () => {
    seed(
      game({
        ratings: [
          { structureId: "structure-1", challengeId: "challenge-1", score: 2, source: "typed" },
        ],
      })
    );
    renderPage();
    expect(exported.filename).toBe("team-structure-game-next-year-s-teams");
    expect(exported.markdown).toBe(gameToMarkdown(byId()));
    expect(exported.markdown).toContain("| Challenge | Today | By journey |");
    expect(exported.markdown).toContain("| A key person leaves. | 2 | – |");
    expect(exported.markdown).toContain("Meddlers is a Management 3.0 practice");
  });
});
