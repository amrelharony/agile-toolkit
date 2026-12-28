import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/**
 * A Button is 36 px high for a mouse. One whose label may wrap (a team's
 * name, a long answer) needs `md-fine:h-auto`, or its second line hangs out
 * of the box and over the button below. `h-auto` alone doesn't do it: the
 * desktop size comes later in the stylesheet and wins.
 */

const SRC = path.join(process.cwd(), "src");

/** Each opening <Button> or <AiButton> tag, with its line. */
function buttonTags(source: string): { line: number; tag: string }[] {
  const out: { line: number; tag: string }[] = [];
  const start = /<(?:Ai)?Button\b/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    let depth = 0;
    let end = m.index;
    for (; end < source.length; end++) {
      const c = source[end];
      if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      else if (c === ">" && depth === 0) break;
    }
    out.push({
      line: source.slice(0, m.index).split("\n").length,
      tag: source.slice(m.index, end),
    });
  }
  return out;
}

it("lets a button whose label may wrap grow on a desktop too", () => {
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) =>
    f.endsWith(".tsx")
  );
  const bad: string[] = [];
  let wrapping = 0;
  for (const file of files) {
    const source = readFileSync(path.join(SRC, file), "utf8");
    if (!source.includes("whitespace-normal")) continue;
    for (const { line, tag } of buttonTags(source)) {
      if (!tag.includes("whitespace-normal") || tag.includes("sm:whitespace-nowrap")) continue;
      wrapping += 1;
      if (!/md-fine:h-(auto|full)\b/.test(tag)) bad.push(`${file}:${line}`);
    }
  }
  expect(bad).toEqual([]);
  // The scan finds them: a renamed class would leave it with nothing to check.
  expect(wrapping).toBeGreaterThan(10);
});
