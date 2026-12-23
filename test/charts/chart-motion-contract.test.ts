// @vitest-environment node
/**
 * Charts share one draw-in (DNA-SPEC section 8): every Recharts series either
 * takes its motion from useChartMotion(), which stays still in a quiet context,
 * or says it stands still. A series with neither falls back to Recharts' own
 * 1.5 s, and moves during a ceremony.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const SERIES = new Set(["Line", "Bar", "Area", "Radar", "Pie", "Scatter"]);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith(".tsx") ? [full] : [];
  });

interface Series {
  where: string;
  motion: "shared" | "still" | "none" | "both";
}

const files = [path.join(SRC, "app"), path.join(SRC, "components")]
  .flatMap(walk)
  .map((file) => ({ file, text: readFileSync(file, "utf8") }))
  .filter(({ text }) => /from "recharts"|charts\/lazy-chart"/.test(text));

const series: Series[] = files.flatMap(({ file, text }) => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: Series[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      SERIES.has(node.tagName.getText())
    ) {
      const props = node.attributes.properties.map((p) => p.getText());
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      found.push({
        where: `${path.relative(process.cwd(), file).split(path.sep).join("/")}:${line}`,
        motion: props.includes("{...chartMotion}")
          ? // A later animation prop would quietly win over the shared one.
            props.some((p) => /^(isAnimationActive|animation\w+)\b/.test(p))
            ? "both"
            : "shared"
          : props.includes("isAnimationActive={false}")
            ? "still"
            : "none",
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
});

describe("chart motion", () => {
  it("finds the site's charts", () => {
    expect(series.filter((s) => s.motion === "shared").length).toBeGreaterThan(50);
    expect(series.filter((s) => s.motion === "still").length).toBeGreaterThan(20);
  });

  it("gives every series the shared draw-in or none at all", () => {
    expect(series.filter((s) => s.motion === "none").map((s) => s.where)).toEqual([]);
    expect(series.filter((s) => s.motion === "both").map((s) => s.where)).toEqual([]);
  });

  it("only takes the shared draw-in from the hook, which knows when it's quiet", () => {
    const spreads = files.filter(({ text }) => text.includes("{...chartMotion}"));
    for (const { file, text } of spreads) {
      expect(text, file).toContain("const chartMotion = useChartMotion();");
    }
  });
});

describe("the value box", () => {
  it("never leaves a figure in Recharts' black, which the dark themes can't show", () => {
    // What Recharts writes for a series with no colour of its own (bars
    // coloured by <Cell>), and the rule in globals.css that answers it.
    const css = readFileSync(path.join(SRC, "app/globals.css"), "utf8");
    expect(css).toMatch(
      /\.recharts-tooltip-item\[style\*="color: rgb\(0, 0, 0\)"\]\s*\{\s*color: var\(--text\) !important/
    );
  });
});
