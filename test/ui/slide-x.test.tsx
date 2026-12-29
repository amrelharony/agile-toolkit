import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollFadeMask } from "@/app/(tools)/canvas/hooks/use-scroll-edges";
import { SLIDE_CURRENT, SlideX, slideTo } from "@/components/shared/slide-x";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { setScroll } from "../canvas/scroll-metrics";

const at = (left: number, right: number) => ({ left, right, width: right - left }) as DOMRect;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SlideX", () => {
  it("fades the end that still holds something", () => {
    render(<SlideX data-testid="row">days</SlideX>);
    const row = screen.getByTestId("row");
    expect(row.style.getPropertyValue("--scroll-fade")).toBe("none");
    setScroll(row, { scrollLeft: 0, clientWidth: 320, scrollWidth: 900 });
    fireEvent.scroll(row);
    expect(row.style.getPropertyValue("--scroll-fade")).toBe(
      scrollFadeMask("x", { before: false, after: true })
    );
  });

  it("follows on width changes without stealing a manual scroll when a card grows", () => {
    const callbacks = new Set<() => void>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private callback: () => void) {}
        observe() {
          callbacks.add(this.callback);
        }
        disconnect() {
          callbacks.delete(this.callback);
        }
      }
    );
    const { unmount } = render(
      <SlideX data-testid="row">
        <span {...SLIDE_CURRENT}>Friday</span>
      </SlideX>
    );
    const row = screen.getByTestId("row");
    const day = screen.getByText("Friday");
    vi.spyOn(row, "getBoundingClientRect").mockReturnValue(at(10, 310));
    vi.spyOn(day, "getBoundingClientRect").mockReturnValue(at(600, 700));
    setScroll(row, { scrollLeft: 0, clientWidth: 300, scrollWidth: 900 });
    callbacks.forEach((fn) => fn());
    expect(row.scrollLeft).toBe(490);
    row.scrollLeft = 24;
    callbacks.forEach((fn) => fn());
    expect(row.scrollLeft).toBe(24);
    unmount();
    expect(callbacks.size).toBe(0);
  });

  it("slides to a piece out of sight, and leaves one in sight where it is", () => {
    render(
      <SlideX data-testid="row">
        <span {...SLIDE_CURRENT}>Day 5</span>
      </SlideX>
    );
    const row = screen.getByTestId("row");
    const day = screen.getByText("Day 5");
    vi.spyOn(row, "getBoundingClientRect").mockReturnValue(at(10, 310));
    const place = vi.spyOn(day, "getBoundingClientRect").mockReturnValue(at(600, 700));
    slideTo(row, day);
    expect(row.scrollLeft).toBe(490);
    place.mockReturnValue(at(110, 210));
    slideTo(row, day);
    expect(row.scrollLeft).toBe(490);
  });
});

describe("TabsList", () => {
  it("fades the end that hides a tab, and only then", () => {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">People</TabsTrigger>
          <TabsTrigger value="b">Office days</TabsTrigger>
        </TabsList>
      </Tabs>
    );
    const list = screen.getByRole("tablist");
    expect(list.style.getPropertyValue("--scroll-fade")).toBe("none");
    setScroll(list, { scrollLeft: 0, clientWidth: 300, scrollWidth: 420 });
    fireEvent.scroll(list);
    expect(list.style.getPropertyValue("--scroll-fade")).toBe(
      scrollFadeMask("x", { before: false, after: true })
    );
  });
});
