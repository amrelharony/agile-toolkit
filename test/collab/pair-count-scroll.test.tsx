import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { FacilitatorPair } from "@/components/collab/vote-room/facilitator-pair";
import type { SavePairRound } from "@/components/collab/vote-room/save-round";
import { PAIR_SHEET } from "../realtime/vote-room-fixtures";

/**
 * A pair round's count tables scroll sideways on a phone (five columns of
 * boxes are wider than the card). While columns are hidden to the right, the
 * right edge fades, the cue that it scrolls; scrolled to its end, or when the
 * table fits, nothing fades.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

const saved = {
  scrollWidth: Object.getOwnPropertyDescriptor(Element.prototype, "scrollWidth"),
  clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth"),
};

/** Every element reports these widths, as a phone's narrow card would. */
function widths(scrollWidth: number, clientWidth: number) {
  Object.defineProperty(Element.prototype, "scrollWidth", {
    configurable: true,
    get: () => scrollWidth,
  });
  Object.defineProperty(Element.prototype, "clientWidth", {
    configurable: true,
    get: () => clientWidth,
  });
}

afterEach(() => {
  for (const [key, desc] of Object.entries(saved)) {
    if (desc) Object.defineProperty(Element.prototype, key, desc);
  }
});

function setup() {
  return render(
    <FacilitatorPair
      tool="kano-model"
      sheet={PAIR_SHEET}
      onSave={vi.fn<SavePairRound>()}
      renderResults={() => null}
    />
  );
}

describe("a pair round's count table", () => {
  it("fades its right edge while columns are hidden there", () => {
    widths(400, 260);
    const { container } = setup();
    expect(container.querySelectorAll("[data-scroll-fade]")).toHaveLength(PAIR_SHEET.items.length);
  });

  it("drops the fade once that table is scrolled to its end", () => {
    widths(400, 260);
    const { container } = setup();
    const fade = container.querySelector("[data-scroll-fade]");
    const scroller = fade?.parentElement?.firstElementChild as HTMLElement;
    Object.defineProperty(scroller, "scrollLeft", { configurable: true, value: 140 });
    fireEvent.scroll(scroller);
    expect(container.querySelectorAll("[data-scroll-fade]")).toHaveLength(
      PAIR_SHEET.items.length - 1
    );
  });

  it("fades nothing when the table fits", () => {
    widths(260, 260);
    const { container } = setup();
    expect(container.querySelector("[data-scroll-fade]")).toBeNull();
  });
});
