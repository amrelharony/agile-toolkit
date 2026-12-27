/**
 * A chart with a sentence or a table beside it is hidden from screen readers
 * (chart-card.tsx). Recharts makes its drawing a tab stop unless it is told not
 * to, and a tab stop inside something hidden is one with no name.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const TOOLS = path.join(process.cwd(), "src/app/(tools)");
const CHART =
  /<(?:Line|Bar|Radar|Scatter|Pie|Composed|Area)Chart\b(?!\s+accessibilityLayer=\{false\})/g;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(path.join(dir, e.name))
      : /\.tsx$/.test(e.name)
        ? [readFileSync(path.join(dir, e.name), "utf8")]
        : []
  );
}

describe("a chart with a table beside it", () => {
  it("is no tab stop", () => {
    const left: string[] = [];
    for (const { name } of readdirSync(TOOLS, { withFileTypes: true })) {
      const charts = path.join(TOOLS, name, "charts.tsx");
      if (!existsSync(charts)) continue;
      // Tools whose every chart comes with a table: "View as table" on the card.
      const all = sources(path.join(TOOLS, name)).join("\n");
      if (!/\btable=\{/.test(all)) continue;
      // The prop may stand anywhere in the tag.
      const text = readFileSync(charts, "utf8");
      for (const m of Array.from(text.matchAll(CHART))) {
        const tag = text.slice(m.index, text.indexOf(">\n", m.index));
        if (!tag.includes("accessibilityLayer={false}")) left.push(`${name}: ${m[0]}`);
      }
    }
    expect(left).toEqual([]);
  });
});
