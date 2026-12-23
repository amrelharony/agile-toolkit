// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultToolCount, getShelfTools } from "@/lib/tools/catalog";

/**
 * Audit V3 SYS-10 (the counts half): README's "About 80 tools ... some 30
 * more" and PROJECT_STATE's "42 tools" had drifted from the catalog. README
 * now gives the catalog's counts in round figures, and this keeps them
 * within 10 % of it. PROJECT_STATE says it is a dated snapshot and points
 * at README and the catalog for the current counts.
 */

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const near = (stated: number, actual: number) => Math.abs(stated - actual) / actual <= 0.1;

describe("tool counts in the docs (SYS-10)", () => {
  it("README's counts are within 10 % of the catalog", () => {
    const readme = read("README.md");
    const main = Number(/About (\d+) tools are in the main navigation/.exec(readme)?.[1]);
    const more = Number(/some\s+(\d+) more for neighbouring work/.exec(readme)?.[1]);
    const actual = { main: defaultToolCount(), more: getShelfTools().length };
    expect(
      { main: near(main, actual.main), more: near(more, actual.more) },
      JSON.stringify(actual)
    ).toEqual({
      main: true,
      more: true,
    });
  });

  it("PROJECT_STATE gives no current count of its own", () => {
    const state = read("PROJECT_STATE.md");
    const header = state.split("\n").find((l) => l.startsWith("> "))!;
    expect(header).toMatch(/snapshot/i);
    expect(header).toMatch(/README/);
  });
});
