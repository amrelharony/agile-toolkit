import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WAITING, fractionOf, fractionScale } from "@/app/(tools)/wsjf/fraction";
import { WsjfRowValues } from "@/app/(tools)/wsjf/wsjf-inputs";
import type { RankedRow } from "@/lib/prioritization/rank";

/** A row's fraction: every part at its own length on one scale for the list. */

const row = (id: string, parts: (number | undefined)[]): RankedRow =>
  ({
    row: { id, title: id },
    values: {
      businessValue: parts[0],
      timeCriticality: parts[1],
      rrOe: parts[2],
      jobSize: parts[3],
    },
  }) as unknown as RankedRow;

const at = (r: RankedRow, rows: RankedRow[]) => fractionOf(r.values, fractionScale(rows));

describe("WSJF's fraction", () => {
  it("lays the three parts end to end, the job size under them on the same scale", () => {
    const big = row("big", [20, 13, 17, 20]);
    const small = row("small", [5, 5, 5, 1]);
    const rows = [big, small];
    expect(fractionScale(rows)).toEqual({ top: 50, open: false });
    expect(at(big, rows)).toEqual({
      over: [
        { key: "businessValue", x: 0, width: 40 },
        { key: "timeCriticality", x: 40, width: 26 },
        { key: "rrOe", x: 66, width: 34 },
      ],
      under: { key: "jobSize", x: 0, width: 40 },
      overWaits: null,
      underWaits: null,
    });
    const f = at(small, rows);
    expect(f.over.map((p) => p.width)).toEqual([10, 10, 10]);
    expect(f.under?.width).toBe(2);
  });

  it("goes by the largest job when it outweighs every cost of delay", () => {
    const rows = [row("a", [1, 1, 1, 20])];
    expect(fractionScale(rows).top).toBe(20);
    expect(at(rows[0], rows).under?.width).toBe(100);
  });

  it("keeps room for a dashed box after the parts a row has", () => {
    const full = row("full", [20, 20, 20, 5]);
    const part = row("part", [20, undefined, 40, undefined]);
    const none = row("none", [undefined, undefined, undefined, undefined]);
    const rows = [full, part, none];
    expect(fractionScale(rows)).toEqual({ top: 60, open: true });
    const f = at(part, rows);
    expect(f.over.map((p) => p.key)).toEqual(["businessValue", "rrOe"]);
    expect(f.overWaits! + WAITING).toBeCloseTo(100);
    expect(f.underWaits).toBe(0);
    expect(at(none, rows)).toEqual({ over: [], under: null, overWaits: 0, underWaits: 0 });
  });

  it("draws nothing for a zero, and doesn't fall over a list of them", () => {
    const rows = [row("zero", [0, 0, 0, 0])];
    expect(at(rows[0], rows)).toEqual({ over: [], under: null, overWaits: null, underWaits: null });
  });

  it("is a picture beside the words, which keep every part and its name", () => {
    const rows = [row("a", [8, 7, undefined, 2])];
    const { container } = render(<WsjfRowValues ranked={rows[0]} rows={rows} />);
    expect(container.querySelector("dl")).toHaveTextContent(
      "BVBusiness value8TCTime criticality7customRR/OERisk reduction / opportunity enablement—SizeJob size2"
    );
    const drawn = container.querySelector("[data-fraction]")!;
    expect(drawn).toHaveAttribute("aria-hidden", "true");
    expect(
      Array.from(drawn.querySelectorAll("[data-part]")).map((el) => el.getAttribute("data-part"))
    ).toEqual(["businessValue", "timeCriticality", "waiting", "jobSize"]);
  });
});
