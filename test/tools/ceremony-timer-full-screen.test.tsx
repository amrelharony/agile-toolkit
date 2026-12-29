import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useFillScreen } from "@/app/(tools)/ceremony-timer/use-fill-screen";

/**
 * The timer's face in full screen: as large as fits, up to twice its size.
 * It was twice its size whatever the screen, and on a laptop the agenda's
 * name and the buttons were off it.
 */

let screenSize = { w: 1366, h: 768 };
/** The face's own size: it wraps its lines in a narrow place, and gets taller. */
let faceSize = { w: 500, h: 570 };

const was = (
  ["clientWidth", "clientHeight", "offsetWidth", "offsetHeight", "scrollWidth"] as const
).map((k) => {
  const proto = k.startsWith("offset") ? HTMLElement.prototype : Element.prototype;
  return { k, proto, d: Object.getOwnPropertyDescriptor(proto, k) };
});
function measure() {
  const wide = (el: HTMLElement): number => {
    if (el.dataset.time !== undefined) return (el.textContent ?? "").length * 28;
    if (el.dataset.ring !== undefined) return Math.min(280, wide(el.parentElement!) - 48);
    const most = parseFloat(el.style.maxWidth) || screenSize.w;
    return Math.min(faceSize.w, most);
  };
  const by: Record<string, (el: HTMLElement) => number> = {
    clientWidth: () => screenSize.w,
    clientHeight: () => screenSize.h,
    offsetWidth: wide,
    scrollWidth: wide,
    offsetHeight: (el) => Math.round((faceSize.h * faceSize.w) / wide(el)),
  };
  for (const { k, proto } of was) {
    Object.defineProperty(proto, k, {
      configurable: true,
      get(this: HTMLElement) {
        return by[k](this);
      },
    });
  }
}

afterEach(() => {
  cleanup();
  for (const { k, proto, d } of was) if (d) Object.defineProperty(proto, k, d);
});

type FaceProps = { full: boolean; label?: string; time?: string };
function Face({ full, label = "Daily", time = "15:00" }: FaceProps) {
  const card = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  useFillScreen(full, card, face);
  return (
    <div ref={card}>
      <div ref={face} data-testid="face">
        {label}
        <div data-ring="">
          <span data-time="">{time}</span>
        </div>
      </div>
    </div>
  );
}
const face = () => screen.getByTestId("face");
const size = () => Number(/scale\(([\d.]+)\)/.exec(face().style.transform)?.[1] ?? 1);
const fits = () =>
  face().offsetWidth * size() <= screenSize.w && face().offsetHeight * size() <= screenSize.h;

describe("the timer's face in full screen", () => {
  it.each([
    [1920, 1200, 2],
    [3840, 2160, 2],
    [1366, 768, 1.3],
    [1440, 900, 1.5],
    [390, 780, 1],
  ])("on %i x %i is drawn %s times its size, all of it on the screen", (w, h, times) => {
    screenSize = { w, h };
    faceSize = { w: 500, h: 570 };
    measure();
    render(<Face full />);
    expect(size()).toBe(times);
    expect(fits()).toBe(true);
  });

  it("keeps an hour and more inside its ring on a phone held upright", () => {
    screenSize = { w: 412, h: 915 };
    faceSize = { w: 380, h: 300 };
    measure();
    const ring = () => face().querySelector<HTMLElement>("[data-ring]")!.offsetWidth;
    const { rerender } = render(<Face full time="59:59" />);
    expect(size()).toBe(1.8);
    // Five minutes more: the face itself is as large as before.
    rerender(<Face full time="1:04:59" />);
    expect(size()).toBe(1.4);
    expect(7 * 28).toBeLessThanOrEqual(ring() * 0.85);
  });

  it("makes room as the face gets taller, and as the screen changes", () => {
    screenSize = { w: 1366, h: 768 };
    faceSize = { w: 500, h: 400 };
    measure();
    const { rerender } = render(<Face full />);
    expect(size()).toBe(1.9);
    faceSize = { w: 500, h: 640 };
    rerender(<Face full label="Sprint Review" />);
    expect(size()).toBe(1.2);
    screenSize = { w: 1920, h: 1400 };
    act(() => {
      fireEvent(window, new Event("resize"));
    });
    expect(size()).toBe(2);
  });

  it("is its own size again on the page", () => {
    screenSize = { w: 1366, h: 768 };
    measure();
    const { rerender } = render(<Face full />);
    rerender(<Face full={false} />);
    expect(face().style.transform).toBe("");
    expect(face().style.maxWidth).toBe("");
  });
});
