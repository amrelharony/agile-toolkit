import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";

const api = vi.hoisted(() => ({
  edit: null as Record<string, ReturnType<typeof vi.fn>> | null,
  view: { fitRect: vi.fn() },
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => api.edit,
  useBoardViewApi: () => api.view,
}));

import BoardListSheet from "@/app/(tools)/canvas/components/board-list-sheet";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useBoardSessionStore } from "@/lib/whiteboard/session-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { cssPx } from "../layout/css-px";
import { frameFixture, mindMapNodeFixture, stickyFixture } from "./object-fixtures";

const note = (id: string, x: number, y: number, content: string, more = {}) =>
  stickyFixture({ id, x, y, w: 200, h: 200, content, z: 5, ...more });
const objects: WhiteboardObject[] = [
  frameFixture({ id: "f1", label: "Went well", x: 0, y: 0, w: 440, h: 700 }),
  frameFixture({ id: "f2", label: "To improve", x: 472, y: 0, w: 440, h: 700 }),
  note("a", 16, 60, "<p>Pairing <b>helped</b></p>", { createdByName: "Mona", tags: ["people"] }),
  note("b", 232, 60, "The demo", { createdByName: "Sam", dotVotes: 2 }),
  note("c", 488, 60, "Flaky tests"),
];

const onClose = vi.fn();
const sheet = (list = objects) => render(<BoardListSheet objects={list} onClose={onClose} />);
const section = (name: string) => screen.getByRole("region", { name: new RegExp(`^${name}`) });
const rowsOf = (name: string) =>
  within(section(name))
    .queryAllByRole("listitem")
    .map((li) => li.getAttribute("data-list-row"));
const selection = () => useCanvasStore.getState().selection;
const tick = (name: RegExp) => fireEvent.click(screen.getByRole("checkbox", { name }));

beforeEach(() => {
  api.edit = {
    addTo: vi.fn(() => ["new"]),
    moveTo: vi.fn(),
    moveToNewFrame: vi.fn(),
    groupBy: vi.fn(),
    sorts: vi.fn(() => ["person"]),
    editObject: vi.fn(() => true),
    deleteSelected: vi.fn(),
  };
  api.view.fitRect.mockClear();
  onClose.mockClear();
  useCanvasStore.setState({ selection: [] });
});
afterEach(() => {
  cleanup();
  useBoardSessionStore.setState({ session: null });
});

describe("the board as a list", () => {
  it("reads each section's notes in plain words, with who wrote them, votes and tags", () => {
    sheet();
    expect(rowsOf("Went well")).toEqual(["a", "b"]);
    expect(rowsOf("To improve")).toEqual(["c"]);
    expect(
      screen.getByRole("button", { name: /^Sticky note: ?Pairing helped ?, ?by Mona · #people$/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Sticky note: ?The demo ?, ?by Sam · 2 votes$/ })
    ).toBeInTheDocument();
  });

  it("goes to a note on the board when its words are pressed", () => {
    sheet();
    fireEvent.click(screen.getByRole("button", { name: /Flaky tests/ }));
    expect(selection()).toEqual(["c"]);
    expect(api.view.fitRect).toHaveBeenCalledWith({ x: 488, y: 60, w: 200, h: 200 }, 0.5, 1);
  });

  it("searches words, tags and people", async () => {
    sheet();
    const box = screen.getByRole("searchbox", { name: "Search the list" });
    for (const [query, ids] of [
      ["flaky", ["c"]],
      ["#people", ["a"]],
      ["sam", ["b"]],
    ] as const) {
      await act(async () => void fireEvent.change(box, { target: { value: query } }));
      expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("data-list-row"))).toEqual(
        ids
      );
    }
    await act(async () => void fireEvent.change(box, { target: { value: "zebra" } }));
    expect(screen.getByText("Nothing says “zebra”.")).toBeInTheDocument();
  });

  it("adds a note to the section whose + was pressed, and keeps the field", () => {
    sheet();
    fireEvent.click(screen.getByRole("button", { name: "Add a note to To improve" }));
    const field = screen.getByRole("textbox", { name: "Add a note to To improve" });
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "Reviews wait" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(api.edit!.addTo).toHaveBeenCalledWith(
      { kind: "frame", id: "f2" },
      "To improve",
      "Reviews wait"
    );
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
  });

  it("keeps what was typed when it couldn't be added", () => {
    api.edit!.addTo.mockReturnValue([]);
    sheet();
    const field = screen.getByRole("textbox", { name: "Add a note to Went well" });
    fireEvent.change(field, { target: { value: "No room" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(field).toHaveValue("No room");
  });

  it("ticks onto the board's selection, and moves what's ticked", async () => {
    sheet();
    tick(/^Pairing/);
    // Ticking now, so the words tick too rather than leave the list.
    fireEvent.click(screen.getByRole("button", { name: /The demo/ }));
    expect(selection()).toEqual(["a", "b"]);
    expect(api.view.fitRect).not.toHaveBeenCalled();
    expect(screen.getByText("2 ticked")).toBeInTheDocument();

    const menu = screen.getByRole("button", { name: "Move to…" });
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "By person" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "By votes" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "To improve" }));
    expect(api.edit!.moveTo).toHaveBeenCalledWith({ kind: "frame", id: "f2" }, "To improve", [
      "a",
      "b",
    ]);
    expect(selection()).toEqual([]);
    expect(screen.queryByText(/ticked$/)).toBeNull();
  });

  it("ticks a whole section, and unticks it", () => {
    sheet();
    tick(/^Flaky/);
    fireEvent.click(screen.getByRole("button", { name: "All of Went well" }));
    expect(selection()).toEqual(["c", "a", "b"]);
    fireEvent.click(screen.getByRole("button", { name: "All of Went well" }));
    expect(selection()).toEqual(["c"]);
  });

  it("puts what's ticked in a new frame with a name", async () => {
    sheet();
    tick(/^Pairing/);
    fireEvent.keyDown(screen.getByRole("button", { name: "Move to…" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "New frame…" }));
    const field = await screen.findByRole("textbox", { name: "Name the new frame for 1 thing" });
    fireEvent.change(field, { target: { value: "Themes" } });
    fireEvent.click(screen.getByRole("button", { name: "Make it" }));
    expect(api.edit!.moveToNewFrame).toHaveBeenCalledWith("Themes", ["a"]);
  });

  it("keeps focus in the list as the bar goes: on what was ticked, or after what's deleted", async () => {
    let set: (list: WhiteboardObject[]) => void = () => {};
    function Live() {
      const [list, setList] = useState(objects);
      set = setList;
      return <BoardListSheet objects={list} onClose={onClose} />;
    }
    render(<Live />);
    const box = (name: RegExp) => screen.getByRole("checkbox", { name });
    const press = (name: string) => {
      const button = screen.getByRole("button", { name });
      button.focus();
      fireEvent.click(button);
    };
    tick(/^Pairing/);
    press("Untick all");
    expect(box(/^Pairing/)).toHaveFocus();

    // Moved: its row is a new one, in its new section.
    tick(/^Pairing/);
    fireEvent.keyDown(screen.getByRole("button", { name: "Move to…" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "To improve" }));
    act(() => set(objects.map((o) => (o.id === "a" ? { ...o, x: 488, y: 300 } : o))));
    expect(rowsOf("To improve")).toEqual(["c", "a"]);
    expect(box(/^Pairing/)).toHaveFocus();
    act(() => set(objects));

    api.edit!.deleteSelected.mockImplementation(() => {
      useCanvasStore.setState({ selection: [] });
      set(objects.filter((o) => o.id !== "a"));
    });
    tick(/^Pairing/);
    act(() => press("Delete"));
    expect(screen.queryByRole("checkbox", { name: /^Pairing/ })).toBeNull();
    expect(box(/^The demo/)).toHaveFocus();
  });

  it("keeps focus in the list when its last note is deleted", () => {
    let set: (list: WhiteboardObject[]) => void = () => {};
    function Live() {
      const [list, setList] = useState<WhiteboardObject[]>([note("only", 0, 0, "The only one")]);
      set = setList;
      return <BoardListSheet objects={list} onClose={onClose} />;
    }
    render(<Live />);
    api.edit!.deleteSelected.mockImplementation(() => {
      useCanvasStore.setState({ selection: [] });
      set([]);
    });
    tick(/^The only one/);
    const button = screen.getByRole("button", { name: "Delete" });
    button.focus();
    act(() => void fireEvent.click(button));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Add a note to On the board" })).toHaveFocus();
  });

  it("goes to the topic that hides a folded one", () => {
    const topics = [
      mindMapNodeFixture({ id: "root", x: 900, y: 900, w: 160, h: 50, collapsed: true }),
      mindMapNodeFixture({ id: "leaf", text: "Tucked", parentNodeId: "root" }),
    ];
    sheet([...objects, ...topics]);
    fireEvent.click(screen.getByRole("button", { name: /Tucked/ }));
    expect(selection()).toEqual(["root"]);
    expect(api.view.fitRect).toHaveBeenCalledWith({ x: 900, y: 900, w: 160, h: 50 }, 0.5, 1);
  });

  it("says nothing of a teammate's private note but that it's hidden", () => {
    const hidden = note("p", 16, 300, "", { privateBy: "someone-else", createdByName: "Lee" });
    sheet([...objects, hidden]);
    const row = screen.getByRole("button", { name: /Hidden until the reveal/ });
    expect(row.textContent).not.toContain("Lee");
  });

  it("is for reading on a viewer's board", () => {
    api.edit = null;
    sheet();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Add a note/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /The demo/ }));
    expect(selection()).toEqual(["b"]);
  });

  it("keeps its search and headings in sight only where a note fits under them", () => {
    sheet();
    const search = screen.getByRole("searchbox", { name: "Search the list" });
    const list = search.closest('[class*="[--list-least:"]')!;
    // What the class that starts so holds in its brackets.
    const held = (el: Element, start: string) =>
      new RegExp(`(?:^|\\s)${start}([^\\]]+)\\]`).exec(el.className)?.[1];
    // Where the search and a heading stay as the rows scroll, px from the top
    // of what scrolls, `room` px tall.
    const stays = (room: number, on: { side?: boolean; touch?: boolean } = {}) =>
      [search, screen.getByRole("heading", { name: /^Went well/ })].map((el) => {
        const row = el.closest(".sticky")!;
        const side = "\\[\\[data-sheet-placement=right\\]_&\\]:";
        return cssPx((on.touch && held(row, "pointer-coarse:top-\\[")) || held(row, "top-\\[")!, {
          percent: room,
          vars: { "--list-least": held(list, `${on.side ? side : ""}\\[--list-least:`)! },
        });
      });
    // A phone held sideways (667x375), and with a notice up: the heading right
    // under the search.
    const sideways = { side: true, touch: true };
    expect(stays(320, sideways)).toEqual([0, 60]);
    expect(stays(239, sideways)).toEqual([0, 60]);
    // With two up, or on a smaller phone with one, those two and the field
    // over the rows are taller than the sheet: they scroll away with the rows.
    for (const top of stays(169, sideways)) expect(top).toBeLessThan(-1000);
    // A laptop's panel, its field under what scrolls: 1280x600 at 125% zoom,
    // and 1366x650 at 150%, with a row in sight.
    expect(stays(186)).toEqual([0, 52]);
    expect(stays(139)).toEqual([0, 52]);
    for (const top of stays(120)) expect(top).toBeLessThan(-1000);
    // Typed in on a phone, it stays: the keyboard leaves the list 111 on a
    // 360x512 page.
    expect(search.closest(".sticky")).toHaveClass("pointer-coarse:focus-within:top-0");
  });

  it("follows the board as it changes", () => {
    let set: (list: WhiteboardObject[]) => void = () => {};
    function Live() {
      const [list, setList] = useState(objects);
      set = setList;
      return <BoardListSheet objects={list} onClose={onClose} />;
    }
    render(<Live />);
    act(() => set(objects.map((o) => (o.id === "c" ? { ...o, x: 16, y: 300 } : o))));
    expect(rowsOf("Went well")).toEqual(["a", "b", "c"]);
    expect(rowsOf("To improve")).toEqual([]);
  });
});
