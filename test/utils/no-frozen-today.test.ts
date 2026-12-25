import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * No page reads the day once and keeps it: hooks/use-today follows the clock
 * past midnight, and useDayClock gives the time that ages are counted from.
 */
describe("the pages", () => {
  const SRC = path.resolve(__dirname, "../../src");
  const files = ["app", "components"].flatMap((dir) =>
    readdirSync(path.join(SRC, dir), { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => path.join(SRC, dir, f))
  );

  // A day read once stays on it overnight; read while rendering, it moves on
  // only when something else happens to render the page.
  it.each<[string, RegExp, string[]]>([
    [
      "keep the day they were opened on",
      /useState(<[^>]*>)?\(\s*(\(\) => )?today(Iso|LocalISO)\(\)/,
      [],
    ],
    ["read the day only as they render", /\n {2}const today = today(Iso|LocalISO)\(\);/, []],
    [
      "keep the time they were opened at",
      /const \[now\] = useState(<[^>]*>)?\(\s*(\(\) => )?(new Date|Date\.now)\(\)/,
      // A sheet that mounts each time it is opened.
      ["app/(tools)/canvas/components/versions-sheet.tsx"],
    ],
  ])("never %s", (_what, pattern, except) => {
    expect(files.length).toBeGreaterThan(500);
    const found = files
      .filter((f) => pattern.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f))
      .sort();
    expect(found).toEqual(except);
  });
});
