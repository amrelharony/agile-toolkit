import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Textarea } from "@/components/ui/textarea";
import { ONE_LINE_AREA } from "@/components/shared/blur-fields";

/**
 * A box that grows with its words (`field-sizing: content`) does so in a
 * browser that doesn't know the property too: older Safaris and Firefoxes
 * showed one line of a long answer, with no way to see the rest.
 */

const real = globalThis.CSS;
let height: PropertyDescriptor | undefined;

/** Twenty pixels a line, one line for each twenty letters. */
beforeEach(() => {
  height = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
  Object.defineProperty(Element.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLTextAreaElement) {
      return Math.max(1, Math.ceil((this.value ?? "").length / 20)) * 20;
    },
  });
});
afterEach(() => {
  vi.stubGlobal("CSS", real);
  if (height) Object.defineProperty(Element.prototype, "scrollHeight", height);
});

const knows = (field: boolean) =>
  vi.stubGlobal("CSS", { supports: (p: string) => field && p === "field-sizing" });
const area = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const long = "Pull the oldest item first, unless it is blocked by another team";

describe("a text box that grows", () => {
  it("takes the height of its words where the browser doesn't", () => {
    knows(false);
    const { rerender } = render(<Textarea className={ONE_LINE_AREA} value={long} readOnly />);
    expect(area().style.height).toBe("80px");
    rerender(<Textarea className={ONE_LINE_AREA} value="Oldest first" readOnly />);
    expect(area().style.height).toBe("20px");
  });

  it("keeps a height it was dragged to", () => {
    knows(false);
    const { rerender } = render(<Textarea className={ONE_LINE_AREA} value={long} readOnly />);
    area().style.height = "300px";
    rerender(<Textarea className={ONE_LINE_AREA} value="Oldest first" readOnly />);
    expect(area().style.height).toBe("300px");
  });

  it("holds the page's height while it measures, or Firefox scrolls it up", () => {
    knows(false);
    const held: string[] = [];
    const { rerender, container } = render(
      <Textarea className={ONE_LINE_AREA} value={long} readOnly />
    );
    Object.defineProperty(container, "offsetHeight", { value: 640 });
    const words = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight")!;
    Object.defineProperty(area(), "scrollHeight", {
      get() {
        held.push(container.style.minHeight);
        return words.get!.call(this);
      },
    });
    rerender(<Textarea className={ONE_LINE_AREA} value="Oldest first" readOnly />);
    expect(new Set(held)).toEqual(new Set(["640px"]));
    expect(container.style.minHeight).toBe("");
  });

  it("is left to the browser where it does", () => {
    knows(true);
    render(<Textarea className={ONE_LINE_AREA} value={long} readOnly />);
    expect(area().style.height).toBe("");
  });

  it("other boxes keep their rows", () => {
    knows(false);
    render(<Textarea rows={3} value={long} readOnly />);
    expect(area().style.height).toBe("");
    expect(area().rows).toBe(3);
  });

  it("still hands its box to whoever asked for it", () => {
    knows(false);
    const ref = { current: null as HTMLTextAreaElement | null };
    render(<Textarea ref={ref} className={ONE_LINE_AREA} value="a" readOnly />);
    expect(ref.current).toBe(area());
  });
});
