/**
 * A new text box's size is one of the bar's named steps (Canvas round 2,
 * PR 1), so the bar marks it (M) rather than a pressed "Custom 18" the
 * user never set. Both ways a text is made (a click, and a drag that
 * didn't go far: the pointer machine) read TEXT_DEFAULT_FONT_SIZE.
 */
import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { WhiteboardObject, WhiteboardText } from "@/lib/stores/workspace-types";
import { useAddObjectAt } from "@/app/(tools)/canvas/hooks/use-add-object-at";
import { TEXT_DEFAULT_FONT_SIZE } from "@/app/(tools)/canvas/constants";
import { readTextSize } from "@/app/(tools)/canvas/components/property-sections/text-sections";
import { FONT_SIZE_STEPS } from "@/app/(tools)/canvas/components/property-sections/shared";

describe("a new text box's size", () => {
  it("is a named step", () => {
    expect(FONT_SIZE_STEPS.map((s) => s.px)).toContain(TEXT_DEFAULT_FONT_SIZE);
  });

  it("marks Medium on the bar, and no Custom, for a text placed with a click", () => {
    const upsert = vi.fn<(obj: WhiteboardObject) => void>();
    const { result } = renderHook(() =>
      useAddObjectAt({
        boardId: "b1",
        stickyColor: "#fde68a",
        tool: "text",
        topZRef: { current: 0 },
        pickedDiagramShape: "",
        upsert,
        setTool: vi.fn(),
        setSelection: vi.fn(),
        setEditingObjectId: vi.fn(),
        pushSnapshot: vi.fn(),
        logActivity: vi.fn(),
      })
    );
    result.current(100, 100);
    const text = upsert.mock.calls[0][0] as WhiteboardText;
    expect(text.type).toBe("text");
    expect(readTextSize([text])).toEqual({ value: "M", custom: null, drawn: 20 });
  });
});
