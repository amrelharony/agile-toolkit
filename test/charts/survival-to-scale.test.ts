import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A survival curve runs over days or minutes. As a category axis it gave the
 * step from day 2 to 3 the same width as the one from 5 to 30.
 */
function chartFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return chartFiles(path);
    return /\.tsx$/.test(name) ? [path] : [];
  });
}

const axes = chartFiles("src/app/(tools)").flatMap((file) => {
  const source = readFileSync(file, "utf8");
  return Array.from(source.matchAll(/<XAxis\b[\s\S]*?dataKey="t"[\s\S]*?\n\s*\/>/g), (m) => ({
    file,
    axis: m[0],
  }));
});

describe("survival curves", () => {
  it("finds the charts of the tools that draw one", () => {
    expect(axes.length).toBeGreaterThanOrEqual(5);
  });

  it.each(axes.map(({ file, axis }) => [file, axis]))("%s draws its days to scale", (_, axis) => {
    expect(axis).toContain('type="number"');
    expect(axis).toMatch(/domain=\{\[0,/);
  });
});
