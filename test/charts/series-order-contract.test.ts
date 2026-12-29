// @vitest-environment node
/**
 * A chart names its series in the order it draws them. Recharts sorts legends
 * and tooltips by name unless told otherwise, so severities read Critical, High,
 * Low, Medium, and a stack was named in another order than it stands in.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const CHART = /^(Bar|Line|Area|Composed|Scatter|Radar)Chart$/;
const SERIES = new Set(["Line", "Bar", "Area", "Radar", "Scatter"]);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith(".tsx") ? [full] : [];
  });

type Tag = ts.JsxSelfClosingElement | ts.JsxOpeningElement;
const isTag = (n: ts.Node): n is Tag => ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n);
const props = (tag: Tag) => tag.attributes.properties.map((p) => p.getText());

const legends: { where: string; props: string[] }[] = [];
const tooltips: { where: string; props: string[] }[] = [];

for (const file of [path.join(SRC, "app"), path.join(SRC, "components")].flatMap(walk)) {
  const text = readFileSync(file, "utf8");
  if (!/from "recharts"|charts\/lazy-chart"/.test(text)) continue;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const where = (n: ts.Node) =>
    `${path.relative(process.cwd(), file).split(path.sep).join("/")}:${
      source.getLineAndCharacterOfPosition(n.getStart()).line + 1
    }`;
  const tagsIn = (node: ts.Node, found: Tag[] = []) => {
    if (isTag(node)) found.push(node);
    ts.forEachChild(node, (child) => void tagsIn(child, found));
    return found;
  };
  for (const tag of tagsIn(source)) {
    if (tag.tagName.getText() === "Legend") legends.push({ where: where(tag), props: props(tag) });
    if (!CHART.test(tag.tagName.getText()) || !ts.isJsxOpeningElement(tag)) continue;
    const inside = tagsIn(tag.parent);
    const several =
      inside.filter((t) => SERIES.has(t.tagName.getText())).length > 1 ||
      inside.some((t) => t.tagName.getText() === "Legend");
    if (!several) continue;
    for (const t of inside) {
      if (t.tagName.getText() === "Tooltip") tooltips.push({ where: where(t), props: props(t) });
    }
  }
}

const sorted = (list: typeof legends, shared: string) =>
  list
    .filter(({ props }) => !props.some((p) => p === shared || /^(itemSorter|content)=/.test(p)))
    .map(({ where }) => where);

describe("the order a chart names its series in", () => {
  it("finds the site's legends and tooltips", () => {
    expect(legends.length).toBeGreaterThan(25);
    expect(tooltips.length).toBeGreaterThan(20);
  });

  it("is the order they are drawn in, in every legend", () => {
    expect(sorted(legends, "{...chartLegend}")).toEqual([]);
  });

  it("is the same in the tooltip of a chart with more than one series", () => {
    expect(sorted(tooltips, "itemSorter={asDrawn}")).toEqual([]);
  });
});
