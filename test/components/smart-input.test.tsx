import { describe, expect, it, vi } from "vitest";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { SmartInput } from "@/components/shared/smart-input";

/**
 * The chip under a predicted value says where the value came from in words:
 * a predictor's fallback id ("default", "default (no history …)") reads as
 * the usual start, never as a raw key; a source in words shows as it is.
 */
function chipFor(source: string) {
  render(
    <SmartInput<number>
      predicted={{ value: 3, confidence: "low", source }}
      onAccept={() => {}}
      render={({ chip }) => <>{chip}</>}
    />
  );
  return screen.getByRole("button", { name: "Suggested: 3, accept" });
}

describe("SmartInput's source line", () => {
  it("reads a fallback id as the usual start", () => {
    expect(chipFor("default")).toHaveTextContent("· usual start");
  });

  it("reads a fallback id with its reason as the usual start too", () => {
    expect(chipFor("default (no historical pages in workspace)")).toHaveTextContent(
      "· usual start"
    );
  });

  it("keeps a source already in words", () => {
    expect(chipFor("Mean across 4 prior sprints")).toHaveTextContent(
      "· Mean across 4 prior sprints"
    );
  });
});

/**
 * Tab in an empty field takes what the chip offers. It must never do less than
 * move on: held back with nothing to take, it shut keyboard users in the field
 * (On-call Roster's expected pages, Capacity Planner's points).
 */
describe("Tab in a SmartInput", () => {
  type Predicted = Parameters<typeof SmartInput<number>>[0]["predicted"];
  function field(predicted: Predicted, value = "") {
    const onAccept = vi.fn();
    render(
      <SmartInput<number>
        predicted={predicted}
        onAccept={onAccept}
        render={({ onTab, chip }) => (
          <>
            <input aria-label="Points" defaultValue={value} onKeyDown={onTab} />
            {chip}
          </>
        )}
      />
    );
    const press = (shiftKey = false) => {
      const input = screen.getByLabelText("Points");
      const event = createEvent.keyDown(input, { key: "Tab", shiftKey });
      fireEvent(input, event);
      return event.defaultPrevented;
    };
    return { onAccept, press };
  }
  const HIGH: Predicted = { value: 30, confidence: "high", source: "Mean across 4 prior sprints" };

  it("takes the prediction when the chip says Tab", () => {
    const { onAccept, press } = field(HIGH);
    expect(press()).toBe(true);
    expect(onAccept).toHaveBeenCalledWith(30);
  });

  it("moves on when nothing is predicted", () => {
    const { onAccept, press } = field({ value: 0, confidence: "none" });
    expect(press()).toBe(false);
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("moves on past a mere suggestion, whose chip doesn't offer Tab", () => {
    const { onAccept, press } = field({ value: 5, confidence: "low", source: "default" });
    expect(press()).toBe(false);
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("goes back on Shift+Tab, and leaves a filled field alone", () => {
    const back = field(HIGH);
    expect(back.press(true)).toBe(false);
    expect(back.onAccept).not.toHaveBeenCalled();
    document.body.innerHTML = "";
    const filled = field(HIGH, "12");
    expect(filled.press()).toBe(false);
    expect(filled.onAccept).not.toHaveBeenCalled();
  });
});
