import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BookPreview } from "@/app/(tools)/book/book-preview";

it("offers the full cover until the viewer loads and keeps the preview on return visits", () => {
  const { unmount } = render(<BookPreview />);
  expect(screen.getByRole("link", { name: "View full cover" })).toBeTruthy();
  const script = 'script[src="/comic-preview.js"]';
  fireEvent.load(document.querySelector(script)!);
  const preview = screen.getByRole("button", { name: "3D preview" });
  expect(preview).toHaveAttribute("aria-haspopup", "dialog");
  expect(preview).toHaveAttribute("data-comic-preview");
  expect(screen.queryByRole("link", { name: "View full cover" })).toBeNull();

  unmount();
  render(<BookPreview />);
  expect(screen.getByRole("button", { name: "3D preview" })).toBeEnabled();
  expect(document.querySelectorAll(script)).toHaveLength(1);
});
