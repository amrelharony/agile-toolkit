/**
 * A card's Details while a teammate changes the same card: the form shows
 * their values in every field you haven't typed in, and Save sends only
 * what you typed, so nothing of theirs goes back to how it was.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CardDetailModal } from "@/app/(tools)/canvas/components/card-detail-modal";
import type { WhiteboardCard } from "@/lib/stores/workspace-types";
import { cardFixture } from "./object-fixtures";

const before = cardFixture({
  id: "c1",
  title: "Fix login",
  assignee: "Sam",
  points: 3,
  status: "todo",
  due: "2026-03-01T00:00:00.000Z",
  tags: ["web"],
});
const teammates: WhiteboardCard = {
  ...before,
  title: "Fix login on Safari",
  assignee: "Mona",
  points: 8,
  status: "review",
  due: "2026-04-02T00:00:00.000Z",
  tags: ["web", "safari"],
  version: 2,
};

/** Opens the details, then lets the teammate's change land. */
function open(typedFirst?: () => void) {
  const onPatch = vi.fn();
  const modal = (card: WhiteboardCard) => (
    <CardDetailModal card={card} onPatch={onPatch} onClose={() => {}} />
  );
  const { rerender } = render(modal(before));
  typedFirst?.();
  rerender(modal(teammates));
  return onPatch;
}

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: /save/i }));

afterEach(cleanup);

describe("a card's details while a teammate changes the card", () => {
  it("saves only what you typed", () => {
    const onPatch = open();
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Fix login on Safari");
    expect(screen.getByLabelText(/Assignee/)).toHaveValue("Mona");
    expect(screen.getByLabelText(/Points/)).toHaveValue(8);
    expect(screen.getByLabelText(/Due/)).toHaveValue("2026-04-02");
    type(/Description/, "Steps to repeat");
    save();
    expect(onPatch.mock.calls).toEqual([["c1", { description: "Steps to repeat" }]]);
  });

  it("saves nothing when you typed nothing", () => {
    const onPatch = open();
    save();
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("keeps what you were typing when their change lands", () => {
    const onPatch = open(() => type(/^Title/, "Fix login and logout"));
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Fix login and logout");
    save();
    expect(onPatch.mock.calls).toEqual([["c1", { title: "Fix login and logout" }]]);
  });
});
