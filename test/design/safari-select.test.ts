import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Safari knows `user-select` only as `-webkit-user-select`. Written the other
 * way alone, "nothing here can be selected" does nothing there: a pen stroke
 * over the board lit up the words of every note it passed.
 */
const SRC = join(__dirname, "../../src");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]
  );

describe("what can't be selected, can't be in Safari either", () => {
  it("in the classes", () => {
    const css = readFileSync(join(SRC, "app/globals.css"), "utf8");
    for (const what of ["none", "text", "all"]) {
      expect(css).toMatch(
        new RegExp(`\\.select-${what} \\{\\s*-webkit-user-select: ${what};\\s*\\}`)
      );
    }
  });

  it("in styles written by hand", () => {
    for (const file of files(SRC).filter((f) => /\.(tsx?|css)$/.test(f))) {
      const text = readFileSync(file, "utf8");
      const plain = text.match(/(?<![-\w])(userSelect|user-select):/g)?.length ?? 0;
      const safari = text.match(/WebkitUserSelect:|-webkit-user-select:/g)?.length ?? 0;
      expect(safari, file).toBeGreaterThanOrEqual(plain);
    }
  });
});
