/** The card's Tags box is comma separated: an Arabic keyboard's comma splits it too. */

import { expect, it, vi } from "vitest";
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
