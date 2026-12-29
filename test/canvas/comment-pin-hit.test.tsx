/**
 * A comment pin under a finger (PR 13 of the mobile-first Canvas plan).
 * The pin is drawn 24 px; on a coarse pointer an invisible ::before grows
 * what takes its presses to 44 px or more, without moving or resizing
 * what's drawn. A fine pointer keeps the drawn box. jsdom has no layout,
 * so the classes say it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CommentPins } from "@/app/(tools)/canvas/components/comment-pins";
import { PIN_TOUCH_HIT_CLASS } from "@/app/(tools)/canvas/lib/touch-hit";
import type { WhiteboardCommentThread } from "@/lib/stores/workspace-types";

afterEach(cleanup);

const thread = (extra: Partial<WhiteboardCommentThread> = {}): WhiteboardCommentThread => ({
  id: "th1",
  boardId: "b",
  x: 200,
  y: 150,
  comments: [{ id: "c1", author: "u1", text: "Hi", at: "2026-01-01T00:00:00.000Z" }],
  ...extra,
});

function renderPins(threads: WhiteboardCommentThread[], onPinClick = vi.fn()) {
  render(
    <CommentPins
      threads={threads}
      objectsById={new Map()}
      camera={{ x: 50, y: 0, zoom: 2 }}
      activeThreadId={null}
      onPinClick={onPinClick}
    />
  );
  return onPinClick;
}

const pin = () => screen.getByRole("button", { name: /Comment thread 1 of 1/ });

describe("a comment pin's hit area", () => {
  it("grows to a fingertip's on a coarse pointer, from a ::before", () => {
    renderPins([thread()]);
    const classes = pin().className.split(/\s+/);
    for (const c of PIN_TOUCH_HIT_CLASS.split(" ")) expect(classes).toContain(c);
    // 12 px each side of the 24 px pin: 44 px at least, inside its 2 px border.
    expect(classes).toContain("pointer-coarse:before:-inset-3");
  });

  it("is a coarse pointer's only: a fine one keeps the drawn box", () => {
    renderPins([thread()]);
    const classes = pin().className.split(/\s+/).filter(Boolean);
    expect(classes.length).toBeGreaterThan(0);
    for (const c of classes) expect(c.startsWith("pointer-coarse:")).toBe(true);
  });

  it("leaves the pin drawn where and as it was", () => {
    renderPins([thread()]);
    // World (200, 150) at camera (50, 0) x2: screen (300, 300), the pin centred on it.
    expect(pin().style).toMatchObject({
      position: "absolute",
      left: "288px",
      top: "288px",
      width: "24px",
      height: "24px",
    });
    // The balloon is drawn upright, its count in it: the box isn't turned.
    expect(pin().style.transform).toBe("");
  });

  it("still opens its thread on a click, and only its own", () => {
    const onPinClick = renderPins([thread()]);
    const outside = vi.fn();
    document.addEventListener("click", outside);
    try {
      fireEvent.click(pin());
    } finally {
      document.removeEventListener("click", outside);
    }
    expect(onPinClick).toHaveBeenCalledWith("th1");
    expect(outside).not.toHaveBeenCalled();
  });
});
