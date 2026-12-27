import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AmrBeside } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { ExampleNotice } from "@/components/tool-frame/example-data";
import { MASCOT_SPRITE_URL, MASCOT_WAITING_URL } from "@/components/agent/mascot/mascot-asset";
import { SHEET } from "@/components/agent/mascot/engine/figure-metrics";
import { AMR_NO_SPRINT } from "@/lib/mascot/pictures/no-sprint";
import { AMR_PICTURE_H } from "@/lib/mascot/pictures/picture";

describe("EmptyState", () => {
  it("puts the call site's own words in a balloon, announced as status", () => {
    render(<EmptyState>No retro yet. Pick a format below.</EmptyState>);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("No retro yet. Pick a format below.");
    expect(status.closest(".balloon")).not.toBeNull();
  });

  it("shows the picture its call site names, lazy, with its own words for a screen reader", () => {
    render(<EmptyState picture={AMR_NO_SPRINT}>No sprints yet.</EmptyState>);
    const amr = screen.getByRole<HTMLImageElement>("img", { name: AMR_NO_SPRINT.alt });
    expect(amr.getAttribute("src")).toBe(AMR_NO_SPRINT.src);
    expect(amr).toHaveAttribute("loading", "lazy");
    // Its own size in the HTML, so the balloon doesn't move when it arrives.
    expect(amr).toHaveAttribute("width", String(AMR_NO_SPRINT.w));
    expect(amr).toHaveAttribute("height", String(AMR_PICTURE_H));
    // Phones keep a picture and leave out the plain waiting figure (editorial.css).
    expect(amr.closest("[data-picture]")).not.toBeNull();
  });

  it("waits instead when the picture can't load", () => {
    render(<EmptyState picture={AMR_NO_SPRINT}>No sprints yet.</EmptyState>);
    fireEvent.error(screen.getByRole("img", { name: AMR_NO_SPRINT.alt }));
    expect(screen.getByRole("img", { name: "Amr, waiting" })).toBeInTheDocument();
  });

  it("without one, shows the lazy waiting frame without fetching the full animation sheet", () => {
    render(<EmptyState>Nothing here.</EmptyState>);
    const amr = screen.getByRole<HTMLImageElement>("img", { name: "Amr, waiting" });
    // Phones leave this one out: the corner Amr already says as much (editorial.css).
    expect(amr.closest("[data-picture]")).toBeNull();
    expect(amr.getAttribute("src")).toBe(MASCOT_WAITING_URL);
    expect(amr.getAttribute("src")).not.toBe(MASCOT_SPRITE_URL);
    expect(amr).toHaveAttribute("loading", "lazy");
    expect(amr).toHaveAttribute("width", "72");
    expect(amr).toHaveAttribute("height", String(Math.round((72 * SHEET.cellH) / SHEET.cellW)));
    expect(amr).toHaveAttribute("decoding", "async");
  });

  it("keeps the action inside the balloon", () => {
    render(<EmptyState action={<button>Load an example</button>}>Nothing here.</EmptyState>);
    expect(
      screen.getByRole("button", { name: "Load an example" }).closest(".balloon")
    ).not.toBeNull();
  });

  // Rendering here can't see this: jsdom has no server/client boundary, and a
  // page breaks only when a live request reaches it.
  it("can take an icon from a server page", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/components/shared/empty-state.tsx"),
      "utf8"
    );
    expect(source).not.toMatch(/^\s*["']use client["']/m);
  });
});

describe("AmrBeside", () => {
  it("leaves the words to the message: he is decorative beside it", () => {
    const { container } = render(
      <AmrBeside picture={AMR_NO_SPRINT}>
        <p role="status">Nothing matches these filters.</p>
      </AmrBeside>
    );
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
    expect(screen.getByRole("status").textContent).toBe("Nothing matches these filters.");
  });

  it("leaves the message to its words when the picture can't load", () => {
    const { container } = render(<AmrBeside picture={AMR_NO_SPRINT}>Words</AmrBeside>);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("Words");
  });

  it("says when he stands in a bar many pages carry, so another picture can take over", () => {
    const { container } = render(
      <>
        <AmrBeside picture={AMR_NO_SPRINT}>A message</AmrBeside>
        <ExampleNotice onClear={() => {}} />
      </>
    );
    expect(Array.from(container.querySelectorAll("img"), (img) => img.dataset.amrPicture)).toEqual([
      "message",
      "aside",
    ]);
    const css = readFileSync(path.join(process.cwd(), "src/app/editorial.css"), "utf8");
    expect(css).toMatch(
      /:has\(\[data-amr-picture="message"\]\) \[data-amr-picture="aside"\] \{\s*display: none;/
    );
  });

  it("steps aside for a visitor who asked to save data", () => {
    vi.stubGlobal("navigator", { ...navigator, connection: { saveData: true } });
    const { container } = render(<AmrBeside picture={AMR_NO_SPRINT}>Words</AmrBeside>);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("Words");
    vi.unstubAllGlobals();
  });
});
