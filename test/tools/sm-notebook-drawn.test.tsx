/** The notebook's drawn marks: a week's days and slips, a slip's leaf, the labels and the counts' bars. */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  EventPicture,
  NoteLeaf,
  TagButton,
  WeekShelf,
  daysOfWeek,
} from "@/app/(tools)/sm-notebook/marks";
import { WeekView } from "@/app/(tools)/sm-notebook/week-view";
import type { NoteCardProps } from "@/app/(tools)/sm-notebook/note-card";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NOTEBOOK_EVENTS } from "@/lib/notebook/model";
import { NOTE_TEMPLATES } from "@/lib/notebook/templates";
import { NoteForm } from "@/app/(tools)/sm-notebook/note-form";
import { emptyNoteDraft } from "@/app/(tools)/sm-notebook/form";
import type { NotebookEntry } from "@/lib/stores/workspace-types";

const note = (id: string, date: string, more: Partial<NotebookEntry> = {}): NotebookEntry => ({
  id,
  date,
  body: "Seen.",
  tags: [],
  createdAt: date,
  updatedAt: date,
  ...more,
});

const cards = (): Omit<NoteCardProps, "note"> => ({
  today: "2026-12-23",
  knownTags: [],
  canSend: false,
  onSave: vi.fn(),
  onRemove: vi.fn(),
  onLinksChange: vi.fn(),
  getLinks: () => undefined,
  getDraft: () => undefined,
  onDraft: vi.fn(),
});

describe("the week on its shelf", () => {
  const notes = [
    ...Array.from({ length: 7 }, (_, i) => note(`m${i}`, "2026-12-21")),
    note("w", "2026-12-23"),
    note("s", "2026-12-27"),
    note("next", "2026-12-28"),
    note("odd", "2026-02-30"),
  ];

  it("counts each day from Monday to Sunday, and no other day", () => {
    expect(daysOfWeek(notes, "2026-12-21")).toEqual([
      { day: "2026-12-21", notes: 7 },
      { day: "2026-12-22", notes: 0 },
      { day: "2026-12-23", notes: 1 },
      { day: "2026-12-24", notes: 0 },
      { day: "2026-12-25", notes: 0 },
      { day: "2026-12-26", notes: 0 },
      { day: "2026-12-27", notes: 1 },
    ]);
  });

  it("piles a slip for each note up to five, then dots, and rings today alone", () => {
    const { container } = render(
      <WeekShelf days={daysOfWeek(notes, "2026-12-21")} today="2026-12-23" />
    );
    const days = Array.from(container.querySelectorAll("[data-notes]"));
    expect(days.map((d) => d.querySelectorAll("[data-slip]").length)).toEqual([
      5, 0, 1, 0, 0, 0, 1,
    ]);
    expect(days.map((d) => Boolean(d.querySelector("[data-today]")))).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("rings no day of another week", () => {
    const { container } = render(
      <WeekShelf days={daysOfWeek(notes, "2026-12-14")} today="2026-12-23" />
    );
    expect(container.querySelector("[data-today]")).toBeNull();
  });
});

describe("the counts", () => {
  it("draws tags and events on one scale", () => {
    const notes = [
      note("a", "2026-12-21", { tags: ["blockers"], event: "daily-scrum" }),
      note("b", "2026-12-21", { tags: ["blockers"], event: "daily-scrum" }),
      note("c", "2026-12-22", { tags: ["blockers"], event: "retro" }),
      note("d", "2026-12-22", { tags: ["blockers", "wellbeing"] }),
      note("e", "2026-12-22", { event: "a workshop" }),
    ];
    render(
      <TooltipProvider>
        <WeekView
          notes={notes}
          today="2026-12-23"
          cards={cards}
          openRead={{ current: null }}
          onKeep={vi.fn()}
        />
      </TooltipProvider>
    );
    const widths = (name: string) =>
      Array.from(
        screen.getByRole("region", { name }).querySelectorAll<HTMLElement>(".meter-fill"),
        (f) => f.style.width
      );
    expect(widths("By tag")).toEqual(["100%", "25%"]);
    expect(widths("By event")).toEqual(["50%", "25%", "25%"]);
    // An event without a picture keeps its place, or its bar would be drawn longer than its equals.
    const rows = within(screen.getByRole("region", { name: "By event" })).getAllByRole("listitem");
    const own = rows.find((r) => r.textContent?.includes("a workshop"));
    expect(own?.querySelector("[data-no-picture]")).not.toBeNull();
    expect(rows.filter((r) => r.querySelector("[data-no-picture]"))).toHaveLength(1);
  });
});

describe("a slip's marks", () => {
  it("has a leaf for a day on the calendar, and none for a day that isn't", () => {
    const { container, rerender } = render(<NoteLeaf date="2026-12-23" />);
    expect(container.querySelector("[data-leaf]")).toHaveTextContent("23");
    // Read as a date it would be 2 March.
    rerender(<NoteLeaf date="2026-02-30" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("has a picture for every event the page offers, and none for another", () => {
    for (const e of NOTEBOOK_EVENTS) {
      const { container, unmount } = render(<EventPicture event={e.id} />);
      expect(container.querySelector("svg"), e.id).not.toBeNull();
      unmount();
    }
    for (const event of ["a workshop", "constructor"]) {
      const { container, unmount } = render(<EventPicture event={event} />);
      expect(container, event).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("ties a label's string only while it filters, and keeps its name", () => {
    const press = vi.fn();
    const label = (pressed: boolean) => (
      <TagButton pressed={pressed} onClick={press}>
        blockers
      </TagButton>
    );
    const { rerender } = render(label(false));
    const button = screen.getByRole("button", { name: "blockers", pressed: false });
    expect(button.querySelector("[data-tied]")).toBeNull();
    fireEvent.click(button);
    expect(press).toHaveBeenCalledTimes(1);
    rerender(label(true));
    expect(
      screen.getByRole("button", { name: "blockers", pressed: true }).querySelector("[data-tied]")
    ).not.toBeNull();
  });
});

it("gives every template a picture beside its own name", async () => {
  render(
    <NoteForm
      initial={() => emptyNoteDraft("2026-12-23")}
      today="2026-12-23"
      knownTags={[]}
      submitLabel="Save note"
      onSave={vi.fn()}
    />
  );
  const group = within(await screen.findByRole("group", { name: "Start from a template" }));
  for (const t of NOTE_TEMPLATES) {
    expect(
      group.getByRole("button", { name: t.label }).querySelector("svg"),
      t.label
    ).not.toBeNull();
  }
});
