// @vitest-environment node
/**
 * Every chart has the same two axes (DNA-SPEC §9, "In a chart"). Written by hand
 * they drifted apart: three sizes of type, tick marks on some, the library's black
 * frame on others. And a second value axis draws two measures as if they could be
 * compared: 50% satisfied stood level with an NPS of 0.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const SHARED = /^<[XY]Axis\s+(dataKey="\w+"\s+)?\{\.\.\.(baseAxis|valueAxis|nameAxis|toolAxis)\}/;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith(".tsx") ? [full] : [];
  });

const charts = [path.join(SRC, "app"), path.join(SRC, "components")]
  .flatMap(walk)
  .map((file) => ({
    name: path.relative(process.cwd(), file).split(path.sep).join("/"),
    text: readFileSync(file, "utf8"),
  }))
  .filter(({ text }) => /from "recharts"|charts\/lazy-chart"/.test(text));

describe("chart axes", () => {
  it("finds the charts", () => {
    expect(charts.length).toBeGreaterThan(40);
  });

  it("gives every axis the shared look", () => {
    const own = charts.flatMap(({ name, text }) =>
      Array.from(text.matchAll(/<[XY]Axis\b/g))
        .filter((m) => !SHARED.test(text.slice(m.index)))
        .map((m) => `${name}:${text.slice(0, m.index).split("\n").length}`)
    );
    expect(own).toEqual([]);
  });

  it("reads one scale a chart", () => {
    const two = charts.filter(({ text }) => text.includes("yAxisId")).map(({ name }) => name);
    expect(two).toEqual([]);
  });
});
