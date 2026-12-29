import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BookPreview, BookViewer } from "@/app/(tools)/book/book-preview";
import { COVER_URL, VOLUME_TWO_COVER_URL } from "@/lib/book/art";

it("loads a single viewer for both covers, including on return visits", () => {
  const books = (
    <BookViewer>
      <BookPreview volume={2} />
      <BookPreview volume={1} />
    </BookViewer>
  );
  const { unmount } = render(books);
  expect(screen.getByRole("link", { name: "View full cover of Volume 2" })).toHaveAttribute(
    "href",
    VOLUME_TWO_COVER_URL
  );
  expect(screen.getByRole("link", { name: "View full cover of Volume 1" })).toHaveAttribute(
    "href",
    COVER_URL
  );
  const script = 'script[src="/comic-preview.js"]';
  fireEvent.load(document.querySelector(script)!);
  for (const volume of [2, 1]) {
    const preview = screen.getByRole("button", { name: `3D preview of Volume ${volume}` });
    expect(preview).toHaveAttribute("aria-haspopup", "dialog");
    expect(preview).toHaveAttribute("data-comic-preview", String(volume));
  }
  expect(screen.queryByRole("link", { name: /View full cover/ })).toBeNull();

  unmount();
  render(books);
  expect(screen.getAllByRole("button", { name: /3D preview/ })).toHaveLength(2);
  expect(document.querySelectorAll(script)).toHaveLength(1);
});
