/**
 * The card's Tags box is comma separated: an Arabic keyboard's comma splits
 * it too. A tag or an assignee past its limit stops the save and says so,
 * where it used to be cut without a word.
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CardDetailModal } from "@/app/(tools)/canvas/components/card-detail-modal";
import { cardFixture } from "./object-fixtures";

it("saves tags typed with the Arabic comma as separate tags", () => {
  const onPatch = vi.fn();
  render(<CardDetailModal card={cardFixture({ id: "c1" })} onPatch={onPatch} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText(/^Tags/), { target: { value: "واجهة، سرعة" } });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
  expect(onPatch).toHaveBeenCalledWith("c1", { tags: ["واجهة", "سرعة"] });
});

describe("an assignee or a tag that is too long", () => {
  const open = (card = cardFixture({ id: "c1", assignee: undefined, tags: undefined })) => {
    const onPatch = vi.fn();
    const onClose = vi.fn();
    render(<CardDetailModal card={card} onPatch={onPatch} onClose={onClose} />);
    return { onPatch, onClose };
  };
  const type = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => fireEvent.click(screen.getByRole("button", { name: /^Save/ }));

  it("stops the save, says how long a name may be, and saves it once it is cut", () => {
    const { onPatch, onClose } = open();
    const box = screen.getByLabelText(/Assignee/);
    // Nothing cuts it as it is typed or pasted.
    expect(box).not.toHaveAttribute("maxlength");
    type(/Assignee/, "m".repeat(61));
    expect(screen.queryByRole("alert")).toBeNull();
    save();
    expect(screen.getByRole("alert")).toHaveTextContent("Keep the name to 60 characters.");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveFocus();
    expect(onPatch).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    type(/Assignee/, "m".repeat(60));
    expect(screen.queryByRole("alert")).toBeNull();
    save();
    expect(onPatch).toHaveBeenCalledWith("c1", { assignee: "m".repeat(60) });
  });

  it("stops the save on a tag over 24 characters, or a ninth tag", () => {
    const { onPatch } = open();
    type(/^Tags/, `web, ${"t".repeat(25)}`);
    save();
    expect(screen.getByRole("alert")).toHaveTextContent("Keep a tag to 24 characters.");
    type(/^Tags/, "a,b,c,d,e,f,g,h,i");
    expect(screen.getByRole("alert")).toHaveTextContent("Keep it to 8 tags.");
    save();
    expect(onPatch).not.toHaveBeenCalled();
    type(/^Tags/, "a,b,c,d,e,f,g,h");
    save();
    expect(onPatch).toHaveBeenCalledWith("c1", { tags: ["a", "b", "c", "d", "e", "f", "g", "h"] });
  });

  it("leaves the long name and tags a card came with, whole", () => {
    // From a story or an import, where they may be longer.
    const label = "customer-facing-regression-2026";
    const { onPatch } = open(
      cardFixture({ id: "c1", assignee: "m".repeat(80), tags: [label, "web"] })
    );
    type(/^Tags/, `${label}, web, mobile`);
    save();
    expect(onPatch).toHaveBeenCalledWith("c1", { tags: [label, "web", "mobile"] });
  });
});
