import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { movement, movementText } from "@/lib/hill-chart/model";
import { HillView } from "@/app/(tools)/hill-chart/hill";

/**
 * Hill Chart (audit V3 T136): with no check-in yet, a scope's movement says
 * so instead of "new since then", and the hill marks its top, where 50
 * starts the downhill side.
 */

const chart = { scopes: [{ id: "hscope_1", title: "Design", position: 50 }] } as never;

describe("Hill Chart: before the first check-in, and the top of the hill", () => {
  it("says there's no check-in yet, not new since then", () => {
    const [m] = movement(chart, undefined);
    expect(movementText(m)).toBe("no check-in yet");
    const since = { id: "c1", at: "2026-12-01T09:00:00.000Z", positions: [] };
    expect(movementText(movement(chart, since)[0])).toBe("new since then");
  });

  it("labels the top of the hill", () => {
    render(
      <HillView
        scopes={[{ id: "hscope_1", title: "Design", position: 50 } as never]}
        stuckIds={new Set()}
        onMove={() => {}}
      />
    );
    expect(screen.getByText("Top of the hill: 50 counts as over")).toBeInTheDocument();
  });
});
