/**
 * The Scrum Guide's pictures say what is saved: a page for each of the eight parts, inked
 * once read, with the ribbon where to pick up; the same in the Contents; and a picture for
 * every trouble the page lists.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { PartMark, ReadingPages } from "@/app/(tools)/scrum-guide/reading-marks";
import { setPartRead, useGuideReading } from "@/app/(tools)/scrum-guide/reading-store";
import { STATUS_ART, TROUBLE_ART } from "@/lib/ink/drawings/options/scrum-guide";
import { GUIDE_TOP_SECTIONS } from "@/lib/scrum-guide/ids";
import { PATTERN_TROUBLES } from "@/lib/scrum-patterns/catalog";

beforeEach(() => useGuideReading.setState({ read: [], last: null, showNotes: true }));
afterEach(cleanup);

const pages = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<SVGElement>("[data-page]"), (p) => p.dataset.page === "read");
const ribbonAt = (root: HTMLElement) =>
  Array.from(root.querySelectorAll("[data-page]")).findIndex((p) =>
    p.querySelector("[data-ribbon]")
  );

describe("the reading progress as pages", () => {
  it("has a page for every part, all unread and without a ribbon at first", () => {
    const { container } = render(<ReadingPages read={[]} />);
    expect(pages(container)).toEqual(GUIDE_TOP_SECTIONS.map(() => false));
    expect(ribbonAt(container)).toBe(-1);
  });

  it("inks the very parts that were read, not the first few, and hangs the ribbon on the next", () => {
    const { container } = render(
      <ReadingPages
        read={[GUIDE_TOP_SECTIONS[0].id, GUIDE_TOP_SECTIONS[3].id]}
        pickUp={GUIDE_TOP_SECTIONS[1].id}
      />
    );
    expect(pages(container)).toEqual(GUIDE_TOP_SECTIONS.map((_, i) => i === 0 || i === 3));
    expect(ribbonAt(container)).toBe(1);
  });
});

it("a part's mark in the Contents is ticked once the part is read, and says nothing itself", () => {
  const { id } = GUIDE_TOP_SECTIONS[2];
  const { container } = render(<PartMark id={id} />);
  const mark = () => container.firstElementChild!;
  expect(mark()).toHaveAttribute("aria-hidden", "true");
  expect(mark().querySelector(".ink-fill-success")).toBeNull();
  act(() => setPartRead(id, true));
  expect(mark().querySelector(".ink-fill-success")).not.toBeNull();
  act(() => setPartRead(id, false));
  expect(mark().querySelector(".ink-fill-success")).toBeNull();
});

it("every trouble has a picture of its own", () => {
  const names = PATTERN_TROUBLES.map((t) => TROUBLE_ART[t.id]?.name);
  expect(names).not.toContain(undefined);
  expect(new Set(names).size).toBe(PATTERN_TROUBLES.length);
  expect(Object.keys(TROUBLE_ART)).toHaveLength(PATTERN_TROUBLES.length);
});

it("the three marks have three pictures, and none of them is a tick", () => {
  const drawn = Object.values(STATUS_ART);
  expect(new Set(drawn.map((d) => d.name)).size).toBe(3);
  // Every card shows all three, pressed or not: a tick (one line through three points) would read as marked.
  const tick = /^M[\d.]+ [\d.]+L[\d.]+ [\d.]+L[\d.]+ [\d.]+$/;
  expect(drawn.flatMap((d) => d.strokes).filter((s) => !s.fill && tick.test(s.d))).toEqual([]);
});
