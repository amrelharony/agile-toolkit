/**
 * Recharts measures each axis label in a hidden span it adds to the page. One
 * long name in a chart made that span, and with it the whole page, wider than a
 * phone. globals.css takes the span out of the page's flow, by its id. It also
 * gives the span the axis labels' figures: with narrower ones, the last date on
 * an axis was placed too far right and cut at the chart's edge. And no
 * transition: under reduced motion each lasts 0.01 ms, not 0, and Recharts reads
 * the width before that is over.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("the hidden span Recharts measures labels in", () => {
  it("is fixed, so a long label can't widen the page", () => {
    expect(read("src/app/globals.css")).toMatch(
      /#recharts_measurement_span\s*\{\s*position:\s*fixed\s*!important;\s*\}/
    );
  });

  it("has the figures the axis labels are drawn with", () => {
    const rule = read("src/app/globals.css").match(
      /([^{}]*)\{\s*font-variant-numeric:\s*tabular-nums;\s*\}/g
    );
    const labels = rule?.find((r) => r.includes(".recharts-cartesian-axis-tick-value"));
    expect(labels).toContain("#recharts_measurement_span");
  });

  it("takes a label's size at once under reduced motion, which slows no change to 0", () => {
    expect(read("src/app/globals.css")).toMatch(
      /#recharts_measurement_span\s*\{\s*transition:\s*none\s*!important;\s*\}/
    );
  });

  it("still has that id in the installed Recharts", () => {
    expect(read("node_modules/recharts/lib/util/DOMUtils.js")).toContain(
      "'recharts_measurement_span'"
    );
  });
});
