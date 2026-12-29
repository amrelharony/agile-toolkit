/**
 * What was kept from the notes, drawn: a slip in its kind's paint until it is
 * dropped, its status stamped once it ended, its owner and day beside their words,
 * and how far the follow-ups are as parts of one tube.
 */

import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { ItemRow } from "@/app/(tools)/notes-to-actions/item-row";
import { FollowUps } from "@/app/(tools)/notes-to-actions/notes-to-actions-client";
import { slipStyle } from "@/app/(tools)/notes-to-actions/pad-slip";
import { TooltipProvider } from "@/components/ui/tooltip";
import { KIND_ART } from "@/lib/ink/drawings/options/notes-to-actions";
import { MEETING_NOTE_ITEM_KINDS, type MeetingNoteItem } from "@/lib/stores/workspace-types";

vi.mock("@/components/handoff/send-to-menu", () => ({ SendToMenu: () => null }));

const item = (over: Partial<MeetingNoteItem> = {}): MeetingNoteItem => ({
  id: "a1",
  kind: "action",
  text: "Update the copy",
  status: "open",
  keptAt: "2026-11-20T10:00:00.000Z",
  ...over,
});
const noop = () => {};
const row = (over: Partial<MeetingNoteItem> = {}) =>
  render(
    <TooltipProvider>
      <ItemRow
        item={item(over)}
        editing={false}
        sendBlocked={null}
        source={{ title: "Update the copy", sourceRef: { tool: "notes-to-actions", id: "a1" } }}
        getLinks={() => undefined}
        onLinksChange={noop}
        offerAddToRoster={false}
        onEdit={noop}
        onSave={noop}
        onDrop={noop}
        onAnswer={noop}
        onReopen={noop}
      />
    </TooltipProvider>
  ).container.querySelector("li")!;

describe("a slip", () => {
  it("has a paint and a drawing of its own for each kind", () => {
    const paints = MEETING_NOTE_ITEM_KINDS.map(
      (kind) => (slipStyle({ kind, status: "open" }) as Record<string, string>)["--note"]
    );
    expect(new Set(paints).size).toBe(MEETING_NOTE_ITEM_KINDS.length);
    expect(new Set(MEETING_NOTE_ITEM_KINDS.map((k) => KIND_ART[k].name)).size).toBe(
      MEETING_NOTE_ITEM_KINDS.length
    );
  });

  it("goes back to plain paper, its words struck, once it is dropped", () => {
    expect(slipStyle({ kind: "bug", status: "dropped" })).toEqual({ "--note": "var(--card)" });
    const text = row({ status: "dropped" }).querySelector("[data-item-text]");
    expect(text).toHaveClass("line-through");
    expect(text).toHaveTextContent(/^Update the copy$/);
  });

  it("is stamped with where it ended, in the same words", () => {
    for (const [status, word] of [
      ["sent", "Sent"],
      ["answered", "Answered"],
      ["dropped", "Dropped"],
    ] as const)
      expect(row({ status }).querySelector(".ink-stamp"), status).toHaveTextContent(
        new RegExp(`^${word}$`)
      );
    expect(row().querySelector(".ink-stamp")).toBeNull();
    expect(row()).toHaveTextContent("Open");
  });

  it("shows its owner and day only when it has them", () => {
    const full = row({ owner: "Ana", due: "2026-12-01" });
    expect(full.querySelector("[data-leaf]")).not.toBeNull();
    expect(full).toHaveTextContent("Owner: Ana");
    expect(full).toHaveTextContent("Due 2026-12-01");
    expect(row().querySelector("[data-leaf]")).toBeNull();
    expect(row()).not.toHaveTextContent("Owner");
  });
});

describe("how far the follow-ups are", () => {
  const parts = (counts: { open: number; sent: number; answered: number; dropped: number }) => {
    const total = counts.open + counts.sent + counts.answered + counts.dropped;
    const { container, unmount } = render(<FollowUps counts={{ ...counts, total } as never} />);
    const widths = Array.from(container.querySelectorAll<HTMLElement>(".meter-fill")).map(
      (p) => p.style.width
    );
    unmount();
    return widths;
  };

  it("is each part's share, and what is open is the gap", () => {
    expect(parts({ open: 5, sent: 3, answered: 0, dropped: 2 })).toEqual(["30%", "20%"]);
    expect(parts({ open: 0, sent: 1, answered: 2, dropped: 1 })).toEqual(["25%", "50%", "25%"]);
    expect(parts({ open: 4, sent: 0, answered: 0, dropped: 0 })).toEqual(["0%"]);
  });

  it("isn't there while nothing is kept", () => {
    expect(parts({ open: 0, sent: 0, answered: 0, dropped: 0 })).toEqual([]);
  });
});
