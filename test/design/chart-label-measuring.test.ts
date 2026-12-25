/**
 * Recharts measures each axis label in a hidden span it adds to the page. One
 * long name in a chart made that span, and with it the whole page, wider than a
 * phone. globals.css takes the span out of the page's flow, by its id.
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

  it("still has that id in the installed Recharts", () => {
    expect(read("node_modules/recharts/lib/util/DOMUtils.js")).toContain(
      "'recharts_measurement_span'"
    );
  });
});
