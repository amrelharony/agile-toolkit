/**
 * The parking lot as a car park: an open point stands in a bay as a car in the
 * paint of whoever raised it; a decided one carries a stamp, in its own word; and
 * each decision of the review shows where the point goes.
 */

import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ParkingRow, type ParkingRowProps } from "@/app/(tools)/parking-lot/item-row";
import { ReviewPanel } from "@/app/(tools)/parking-lot/review-panel";
import { personPaint } from "@/components/ink/person-badge";
import type { ParkingLotItem } from "@/lib/stores/workspace-types";

vi.mock("@/components/ai", () => ({ AiButton: () => null, AiSuggestions: () => null }));

const NOW = new Date("2026-06-10T10:00:00.000Z");
const point = (over: Partial<ParkingLotItem> = {}): ParkingLotItem => ({
  id: "p1",
  text: "Who owns the checklist?",
  status: "open",
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  ...over,
});

const noop = () => {};
const row = (item: ParkingLotItem, over: Partial<ParkingRowProps> = {}) => {
  const { container } = render(
    <ul>
      <ParkingRow
        item={item}
        now={NOW}
        editing={false}
        sendBlocked={null}
        offerAddToRoster={false}
        onDiscussed={noop}
        onDrop={noop}
        onReopen={noop}
        onSend={noop}
        onEdit={noop}
        onSave={noop}
        onDelete={noop}
        {...over}
      />
    </ul>
  );
  return container.querySelector("li")!;
};
const inks = (el: Element) =>
  Array.from(el.querySelectorAll("[data-ink]")).map((s) => s.getAttribute("data-ink"));

describe("a parked point", () => {
  it("is a car in its raiser's paint, the same for each of their points", () => {
    expect(inks(row(point({ raisedBy: "Priya" })))).toEqual([`parked-car-${personPaint("Priya")}`]);
    expect(inks(row(point({ id: "p2", raisedBy: "Priya", text: "Another" })))).toEqual([
      `parked-car-${personPaint("Priya")}`,
    ]);
  });

  it("is a car without paint when nobody is named", () => {
    expect(inks(row(point()))).toEqual(["parked-car-paper"]);
  });

  it("leaves its bay once it is decided, stamped with its status", () => {
    for (const [status, word] of [
      ["discussed", "Discussed"],
      ["sent", "Sent"],
      ["dropped", "Dropped"],
    ] as const) {
      const li = row(point({ status, raisedBy: "Priya" }));
      expect(li.querySelector("[data-bay]"), status).toBeNull();
      expect(li.querySelector(".ink-stamp"), status).toHaveTextContent(new RegExp(`^${word}$`));
    }
    expect(row(point()).querySelector(".ink-stamp")).toBeNull();
  });

  it("gives the whole row to its form while it is edited", () => {
    expect(
      row(point({ raisedBy: "Priya" }), { editing: true }).querySelector("[data-bay]")
    ).toBeNull();
  });
});

it("shows where each decision takes the point, on buttons named as they were", () => {
  render(
    <ReviewPanel
      open={[point(), point({ id: "p2", text: "Old idea" })]}
      now={NOW}
      sendBlocked={() => null}
      onDiscussed={noop}
      onDecide={noop}
      onDecideAll={noop}
      decidedText=""
    />
  );
  const cards = within(screen.getByRole("list", { name: "Open points to decide" })).getAllByRole(
    "listitem"
  );
  expect(
    within(cards[0])
      .getAllByRole("button")
      .map((b) => [b.textContent, inks(b)[0]])
  ).toEqual([
    ["Discussed", "talked-over"],
    ["To backlog", "backlog-pile"],
    ["To impediments", "barrier"],
    ["To retro actions", "retro-spanner"],
    ["Drop", "dropped-bin"],
  ]);
  expect(within(cards[1]).getByText("2")).toHaveAttribute("aria-hidden", "true");
});
