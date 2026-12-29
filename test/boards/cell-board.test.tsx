import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { DndContextProps } from "@dnd-kit/core";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * The cell board (P3.0 §3.1, package B): every card moves from its "Move
 * to…" menu, and up and down in a ranked cell, without a drag; a refusal
 * shows under its card and is announced once; the shift is a group of
 * radios; on a phone the tray comes first, then each row's columns as a
 * swipe row; and a card's own fields ride through every move.
 */

const announced = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/components/a11y/live-announcer", () => ({
  useAnnounce: () => (message: string) => announced.calls.push(message),
  LiveAnnouncerProvider: ({ children }: { children: ReactNode }) => children,
}));

const dnd = vi.hoisted(() => ({ props: [] as DndContextProps[] }));
vi.mock("@/lib/sonification/sonified-dnd-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sonification/sonified-dnd-context")>();
  return {
    SonifiedDndContext: (props: DndContextProps) => {
      dnd.props.push(props);
      return <actual.SonifiedDndContext {...props} />;
    },
  };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));

import { CellBoard, type CellBoardProps } from "@/components/boards/cell-board";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BOARD_REFUSALS, type BoardCard, type BoardLayout } from "@/lib/boards/model";

const PILES: BoardLayout = {
  id: "values",
  name: "Values",
  columns: [
    { id: "most", label: "Matters most" },
    { id: "some", label: "Matters some", hint: "Still matters, just less" },
    { id: "less", label: "Matters less" },
  ],
  tray: { label: "Not sorted yet" },
  cardMax: 34,
};

const MOTIVATORS: BoardLayout = {
  id: "motivators",
  name: "Motivators",
  columns: [{ id: "order", label: "Most important at the top" }],
  ranked: true,
  shift: {
    min: -1,
    max: 1,
    label: "How the change moves it",
    down: "Less of it",
    up: "More of it",
  },
  placeAll: true,
  cardMax: 10,
};

const AGENDA: BoardLayout = {
  id: "agenda",
  name: "Agenda",
  columns: [
    { id: "room-1", label: "Room 1", max: 1 },
    { id: "room-2", label: "Room 2", max: 1 },
  ],
  rows: [
    { id: "am", label: "10:00" },
    { id: "pm", label: "13:30" },
  ],
  tray: { label: "Not placed yet" },
  cardMax: 48,
};

type Session = BoardCard & { interest?: number; notes?: string[] };

const card = <C extends BoardCard = BoardCard>(
  id: string,
  text: string,
  col: string | null,
  order: number,
  extra: Partial<C> = {}
): C => ({ id, text, col, order, ...extra }) as C;

const changes = vi.fn();

/** The board with its cards in state, as a page keeps them. */
function Harness<C extends BoardCard>({
  initial,
  ...rest
}: Omit<CellBoardProps<C>, "cards" | "onChange"> & { initial: C[] }) {
  const [cards, setCards] = useState<C[]>(initial);
  return (
    <CellBoard<C>
      {...rest}
      cards={cards}
      onChange={(next, info) => {
        changes(next, info);
        setCards(next);
      }}
      renderActions={
        rest.renderActions ??
        ((c) => (
          <button type="button" onClick={() => setCards((all) => all.filter((x) => x.id !== c.id))}>
            Delete {c.text}
          </button>
        ))
      }
    />
  );
}

function show<C extends BoardCard>(
  props: Omit<CellBoardProps<C>, "cards" | "onChange"> & { initial: C[] }
) {
  return render(<Harness<C> {...props} />, {
    wrapper: ({ children }) => <TooltipProvider>{children}</TooltipProvider>,
  });
}

/**
 * A page whose Delete goes through a layer the card opens, portalled outside
 * the board: a confirm dialog (Team Types while its round is live) or a menu.
 * It also has a button of its own that removes Openness.
 */
function LayeredPage({ initial, inMenu = false }: { initial: BoardCard[]; inMenu?: boolean }) {
  const [cards, setCards] = useState(initial);
  const [asking, setAsking] = useState<BoardCard | null>(null);
  const remove = (id: string) => setCards((all) => all.filter((x) => x.id !== id));
  return (
    <TooltipProvider>
      <button type="button" onClick={() => remove("o")}>
        Remove Openness from the page
      </button>
      <CellBoard
        layout={PILES}
        label="My values"
        cards={cards}
        onChange={setCards}
        renderActions={(c) =>
          inMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button">More: {c.text}</button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => remove(c.id)}>Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button type="button" onClick={() => setAsking(c)}>
              Delete {c.text}
            </button>
          )
        }
      />
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title="Delete this card?"
        confirmLabel="Delete card"
        onConfirm={() => {
          if (asking) remove(asking.id);
        }}
      />
    </TooltipProvider>
  );
}

const THREE_VALUES = [
  card("h", "Honesty", "most", 0),
  card("o", "Openness", "most", 1),
  card("s", "Speed", "less", 0),
];

const openMenu = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });
const group = (name: string) => screen.getByRole("group", { name });
const textsIn = (name: string) =>
  within(group(name))
    .queryAllByRole("listitem")
    .map((li) => li.querySelector("p")?.textContent);
const tick = () => act(() => new Promise((r) => setTimeout(r, 0)));

afterEach(() => {
  announced.calls = [];
  dnd.props = [];
  changes.mockReset();
});

describe("the cell board", () => {
  it("moves a card from its Move to… menu, says where once, and keeps focus on it", async () => {
    show({
      layout: PILES,
      label: "My values",
      initial: [card("h", "Honesty", "most", 0), card("o", "Openness", "most", 1)],
    });
    openMenu("Move to…: Honesty");
    expect(screen.getByRole("menuitem", { name: "Matters most (here now)" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(screen.getByRole("menuitem", { name: "Not sorted yet" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Matters some" }));

    expect(textsIn("Matters some")).toEqual(["Honesty"]);
    expect(textsIn("Matters most")).toEqual(["Openness"]);
    expect(changes).toHaveBeenCalledTimes(1);
    const [next, info] = changes.mock.calls[0];
    expect(info).toEqual({ moved: "h" });
    expect(next).toEqual([card("h", "Honesty", "some", 0), card("o", "Openness", "most", 0)]);
    expect(announced.calls).toEqual(["Moved Honesty to Matters some, 1 of 1."]);
    await tick();
    expect(screen.getByRole("button", { name: "Move to…: Honesty" })).toHaveFocus();
  });

  it("moves a ranked card up and down by name, and refuses past the top", async () => {
    show({
      layout: MOTIVATORS,
      label: "My motivators",
      initial: [
        card("c", "Curiosity", "order", 0),
        card("m", "Mastery", "order", 1),
        card("f", "Freedom", "order", 2),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Move Mastery up" }));
    expect(textsIn("Most important at the top")).toEqual(["Mastery", "Curiosity", "Freedom"]);
    expect(announced.calls).toEqual(["Moved Mastery up, 1 of 3."]);
    await tick();
    expect(screen.getByRole("button", { name: "Move Mastery up" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Move Mastery up" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );

    fireEvent.click(screen.getByRole("button", { name: "Move Curiosity down" }));
    expect(textsIn("Most important at the top")).toEqual(["Mastery", "Freedom", "Curiosity"]);
    expect(announced.calls.at(-1)).toBe("Moved Curiosity down, 3 of 3.");

    changes.mockReset();
    announced.calls = [];
    fireEvent.click(screen.getByRole("button", { name: "Move Mastery up" }));
    expect(changes).not.toHaveBeenCalled();
    expect(announced.calls).toEqual([BOARD_REFUSALS.top]);
    const item = screen.getByText("Mastery").closest("li") as HTMLElement;
    expect(within(item).getByText("This card is already at the top.")).toBeInTheDocument();
    // A ranked board's list is numbered.
    expect(within(group("Most important at the top")).getByRole("list").tagName).toBe("OL");
  });

  it("names its cards' controls with cardLabel", () => {
    show({
      layout: MOTIVATORS,
      label: "My motivators",
      cardLabel: (c) => `motivator ${c.text}`,
      initial: [card("m", "Mastery", "order", 0)],
    });
    expect(screen.getByRole("button", { name: "Move motivator Mastery up" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move to…: motivator Mastery" })).toBeInTheDocument();
  });

  it("shows the tray first, moves cards out of it and back, and has none on a board that places every card", () => {
    const { unmount } = show({
      layout: PILES,
      label: "My values",
      initial: [card("s", "Speed", null, 0), card("h", "Honesty", "most", 0)],
    });
    expect(textsIn("Not sorted yet")).toEqual(["Speed"]);
    openMenu("Move to…: Speed");
    expect(screen.getByRole("menuitem", { name: "Not sorted yet (here now)" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Matters less" }));
    expect(textsIn("Not sorted yet")).toEqual([]);
    expect(textsIn("Matters less")).toEqual(["Speed"]);
    openMenu("Move to…: Honesty");
    fireEvent.click(screen.getByRole("menuitem", { name: "Not sorted yet" }));
    expect(textsIn("Not sorted yet")).toEqual(["Honesty"]);
    expect(announced.calls.at(-1)).toBe("Moved Honesty to Not sorted yet, 1 of 1.");
    unmount();

    show({
      layout: MOTIVATORS,
      label: "My motivators",
      initial: [card("m", "Mastery", "order", 0)],
    });
    expect(screen.queryByRole("group", { name: "Not placed yet" })).toBeNull();
    openMenu("Move to…: Mastery");
    expect(screen.getAllByRole("menuitem").map((i) => i.getAttribute("aria-label"))).toEqual([
      "Most important at the top (here now)",
    ]);
  });

  it("refuses a full cell under the card, announced once and not as a live region", () => {
    show<Session>({
      layout: AGENDA,
      label: "Agenda",
      initial: [
        card<Session>("a", "Kids at work", "room-1", 0, { row: "am" }),
        card<Session>("b", "Pairing", null, 0, { row: null }),
      ],
    });
    openMenu("Move to…: Pairing");
    fireEvent.click(screen.getByRole("menuitem", { name: "Room 1, 10:00 (full)" }));
    expect(changes).not.toHaveBeenCalled();
    expect(announced.calls).toEqual(["This cell is full."]);
    const item = screen.getByText("Pairing").closest("li") as HTMLElement;
    const refusal = within(item).getByText("This cell is full.");
    expect(refusal.closest("[aria-live],[role=status],[role=alert]")).toBeNull();
    expect(textsIn("Not placed yet")).toEqual(["Pairing"]);

    // The next move that goes through clears it.
    openMenu("Move to…: Pairing");
    fireEvent.click(screen.getByRole("menuitem", { name: "Room 2, 10:00" }));
    expect(screen.queryByText("This cell is full.")).toBeNull();
    expect(announced.calls).toEqual([
      "This cell is full.",
      "Moved Pairing to Room 2, 10:00, 1 of 1.",
    ]);
  });

  it("lays out a phone's order: the tray, then each row with its columns, as swipe rows", () => {
    show({ layout: AGENDA, label: "Agenda", initial: [] });
    const board = screen.getByRole("region", { name: "Agenda" });
    const groups = within(board)
      .getAllByRole("group")
      .map((g) => g.getAttribute("aria-label") ?? g.querySelector("h3")?.textContent);
    expect(groups).toEqual([
      "Not placed yet",
      "10:00",
      "Room 1, 10:00",
      "Room 2, 10:00",
      "13:30",
      "Room 1, 13:30",
      "Room 2, 13:30",
    ]);
    // Below md each row's columns are a swipe row of their own.
    const rows = board.querySelectorAll(".scroll-x-snap");
    expect(rows).toHaveLength(2);
    for (const row of Array.from(rows)) {
      for (const lane of Array.from(row.children)) {
        expect(lane.className).toContain("min-w-0");
        expect(lane.className).toMatch(/basis-\[80%\]/);
      }
      // From md it stops scrolling on its own and lays its cells into the board's tracks.
      expect(row.className).toContain("md:grid");
      expect(row.className).toContain("md:col-span-full");
      expect(row.className).toContain("md:grid-cols-subgrid");
      expect(row.className).toContain("md:overflow-visible");
      expect((row as HTMLElement).style.gridTemplateColumns).toBe("");
    }
    // From md every row sits in one grid, in one sideways scroller, below the tray.
    const grids = board.querySelectorAll("[class*='md:overflow-x-auto']");
    expect(grids).toHaveLength(1);
    const grid = grids[0] as HTMLElement;
    expect(grid.className).toContain("md:grid");
    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(grid.contains(group("Not placed yet"))).toBe(false);
    for (const name of ["10:00", "13:30"]) {
      const row = group(name);
      expect(row.parentElement).toBe(grid);
      expect(row.className).toContain("md:col-span-full");
      expect(row.className).toContain("md:grid-cols-subgrid");
      expect(row.querySelectorAll(".scroll-x-snap")).toHaveLength(1);
    }
    // Rows group the menu's cells.
    expect(within(group("Room 1, 10:00")).getByRole("heading", { level: 4 })).toHaveTextContent(
      "Room 1"
    );
  });

  it("from md, scrolls a wide board's rows sideways together, and keeps a board without rows one grid", () => {
    const spaces: BoardLayout = {
      id: "open-space",
      name: "Open Space",
      columns: Array.from({ length: 6 }, (_, i) => ({
        id: `space-${i + 1}`,
        label: `Space ${i + 1}`,
      })),
      rows: [
        { id: "first", label: "10:00" },
        { id: "second", label: "11:00" },
        { id: "third", label: "13:30" },
      ],
      tray: { label: "Not placed yet" },
      cardMax: 48,
    };
    const { unmount } = show({ layout: spaces, label: "Agenda", initial: [] });
    const board = screen.getByRole("region", { name: "Agenda" });
    const scrollers = board.querySelectorAll("[class*='md:overflow-x-auto']");
    expect(scrollers).toHaveLength(1);
    expect((scrollers[0] as HTMLElement).style.gridTemplateColumns).toBe(
      "repeat(6, minmax(10rem, 1fr))"
    );
    // Every slot's cells are in it, and none scrolls apart from the others.
    const rows = board.querySelectorAll(".scroll-x-snap");
    expect(rows).toHaveLength(3);
    for (const row of Array.from(rows)) {
      expect(scrollers[0].contains(row)).toBe(true);
      expect(row.className).toContain("md:overflow-visible");
      // On paper each row has the tracks itself: a subgrid cut by a sheet's end hid its cards.
      expect(row.className).toContain("print:grid-cols-[var(--tracks)]");
    }
    expect((scrollers[0] as HTMLElement).style.getPropertyValue("--tracks")).toBe(
      "repeat(6, minmax(10rem, 1fr))"
    );
    unmount();

    show({ layout: PILES, label: "My values", initial: [] });
    const piles = screen.getByRole("region", { name: "My values" });
    expect(piles.querySelectorAll("[class*='md:overflow-x-auto']")).toHaveLength(0);
    const [only, ...rest] = Array.from(piles.querySelectorAll<HTMLElement>(".scroll-x-snap"));
    expect(rest).toEqual([]);
    expect(only.className).toContain("md:grid");
    expect(only.className).not.toContain("md:grid-cols-subgrid");
    // Three or four columns are never narrower than a card's buttons: with the
    // sidebar open on a tablet they were 94 px, and the buttons ran into the
    // next column.
    expect(only.style.gridTemplateColumns).toBe("repeat(3, minmax(9.25rem, 1fr))");
  });

  it("gives a ranked card's shift as radios, with No change in the middle unless the layout names it", () => {
    const { unmount } = show({
      layout: MOTIVATORS,
      label: "My motivators",
      initial: [card("m", "Mastery", "order", 0)],
    });
    const shift = screen.getByRole("group", { name: "How the change moves it: Mastery" });
    expect(
      within(shift)
        .getAllByRole("radio")
        .map((r) => r.closest("label")?.textContent)
    ).toEqual(["Less of it", "No change", "More of it"]);
    expect(within(shift).getByRole("radio", { name: "No change" })).toBeChecked();
    fireEvent.click(within(shift).getByRole("radio", { name: "More of it" }));
    expect(changes).toHaveBeenCalledWith([card("m", "Mastery", "order", 0, { shift: 1 })], {
      moved: "m",
    });
    expect(within(shift).getByRole("radio", { name: "More of it" })).toBeChecked();
    expect(announced.calls).toEqual(["Mastery: More of it."]);
    fireEvent.click(within(shift).getByRole("radio", { name: "No change" }));
    expect(changes.mock.calls.at(-1)?.[0][0]).not.toHaveProperty("shift");
    unmount();

    show({
      layout: { ...MOTIVATORS, shift: { ...MOTIVATORS.shift!, none: "Stays the same" } },
      label: "My motivators",
      initial: [card("m", "Mastery", "order", 0)],
    });
    expect(screen.getByRole("radio", { name: "Stays the same" })).toBeChecked();
  });

  it("keeps a card's other fields through a move, and leaves the other cards as they were", () => {
    const notes = ["Bring a laptop"];
    const kids = card<Session>("a", "Kids at work", "room-1", 0, {
      row: "am",
      interest: 12,
      notes,
    });
    const pairing = card<Session>("b", "Pairing", null, 0, { row: null, interest: 3 });
    show<Session>({
      layout: AGENDA,
      label: "Agenda",
      initial: [kids, pairing],
      renderCard: (c) => <p>{c.interest} going</p>,
    });
    expect(screen.getByText("12 going")).toBeInTheDocument();
    openMenu("Move to…: Kids at work");
    fireEvent.click(screen.getByRole("menuitem", { name: "Room 2, 13:30" }));
    const [next] = changes.mock.calls[0] as [Session[]];
    expect(next[0]).toEqual({ ...kids, col: "room-2", row: "pm", order: 0 });
    expect(next[0].notes).toBe(notes);
    expect(next[1]).toBe(pairing);
  });

  it("moves focus to the next card when the page removes the one that had it", async () => {
    show({
      layout: PILES,
      label: "My values",
      initial: [
        card("h", "Honesty", "most", 0),
        card("o", "Openness", "most", 1),
        card("s", "Speed", "less", 0),
      ],
    });
    const del = screen.getByRole("button", { name: "Delete Openness" });
    del.focus();
    fireEvent.click(del);
    await tick();
    expect(screen.getByRole("button", { name: "Move to…: Speed" })).toHaveFocus();
    screen.getByRole("button", { name: "Delete Speed" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Delete Speed" }));
    await tick();
    expect(screen.getByRole("button", { name: "Move to…: Honesty" })).toHaveFocus();
    screen.getByRole("button", { name: "Delete Honesty" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Delete Honesty" }));
    await tick();
    expect(screen.getByRole("region", { name: "My values" })).toHaveFocus();
  });

  it("moves focus to the next card once a confirm dialog the card opened has removed it", async () => {
    render(<LayeredPage initial={THREE_VALUES} />);
    const del = screen.getByRole("button", { name: "Delete Openness" });
    del.focus();
    fireEvent.click(del);
    // Focus goes into the dialog, portalled outside the board.
    const confirm = await screen.findByRole("button", { name: "Delete card" });
    confirm.focus();
    fireEvent.click(confirm);
    await tick();
    await tick();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Openness")).toBeNull();
    expect(screen.getByRole("button", { name: "Move to…: Speed" })).toHaveFocus();
  });

  it("moves focus to the next card after a Delete in a menu the card opened", async () => {
    render(<LayeredPage initial={THREE_VALUES} inMenu />);
    screen.getByRole("button", { name: "More: Openness" }).focus();
    openMenu("More: Openness");
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await tick();
    await tick();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByText("Openness")).toBeNull();
    expect(screen.getByRole("button", { name: "Move to…: Speed" })).toHaveFocus();
  });

  it("forgets the card once focus goes elsewhere on the page, so a later removal takes no focus", async () => {
    render(<LayeredPage initial={THREE_VALUES} />);
    screen.getByRole("button", { name: "Move to…: Openness" }).focus();
    const pageButton = screen.getByRole("button", { name: "Remove Openness from the page" });
    pageButton.focus();
    pageButton.blur();
    expect(document.body).toHaveFocus();
    fireEvent.click(pageButton);
    await tick();
    expect(screen.queryByText("Openness")).toBeNull();
    expect(document.body).toHaveFocus();
  });

  it("drops a dragged card on a cell, refusing a full one, with focus left where it was", () => {
    show<Session>({
      layout: AGENDA,
      label: "Agenda",
      initial: [
        card<Session>("a", "Kids at work", "room-1", 0, { row: "am" }),
        card<Session>("b", "Pairing", null, 0, { row: null }),
      ],
    });
    const drop = (id: string, over: string) =>
      act(() =>
        dnd.props.at(-1)?.onDragEnd?.({
          active: { id },
          over: { id: over },
        } as unknown as Parameters<NonNullable<DndContextProps["onDragEnd"]>>[0])
      );
    drop("b", "room-1/am");
    expect(changes).not.toHaveBeenCalled();
    expect(announced.calls).toEqual(["This cell is full."]);
    drop("b", "room-2/pm");
    expect(changes.mock.calls[0][1]).toEqual({ moved: "b" });
    expect(textsIn("Room 2, 13:30")).toEqual(["Pairing"]);
    expect(announced.calls.at(-1)).toBe("Moved Pairing to Room 2, 13:30, 1 of 1.");
    expect(document.body).toHaveFocus();
    drop("a", "(tray)");
    expect(textsIn("Not placed yet")).toEqual(["Kids at work"]);
  });

  it("shows a read-only board without moves or a grip, the shift fixed and the page's actions kept", () => {
    show({
      layout: MOTIVATORS,
      label: "My motivators",
      disabled: true,
      initial: [card("m", "Mastery", "order", 0, { shift: -1 })],
    });
    expect(screen.queryByRole("button", { name: /^Move/ })).toBeNull();
    expect(document.querySelector(".cursor-grab")).toBeNull();
    expect(screen.getByRole("radio", { name: "Less of it" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Less of it" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete Mastery" })).toBeInTheDocument();
    expect(dnd.props).toHaveLength(0);
  });

  it("works without drag, and says how full a capped cell is", () => {
    show({
      layout: AGENDA,
      label: "Agenda",
      drag: false,
      initial: [card("a", "Kids at work", "room-1", 0, { row: "am" })],
    });
    expect(dnd.props).toHaveLength(0);
    expect(document.querySelector(".cursor-grab")).toBeNull();
    expect(within(group("Room 1, 10:00")).getByText("(full)")).toHaveClass("sr-only");
    expect(within(group("Room 1, 10:00")).getByText("1 / 1")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    openMenu("Move to…: Kids at work");
    fireEvent.click(screen.getByRole("menuitem", { name: "Room 1, 13:30" }));
    expect(textsIn("Room 1, 13:30")).toEqual(["Kids at work"]);
  });
});
