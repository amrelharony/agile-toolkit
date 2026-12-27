import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every next/dynamic() loads through part() (components/shared/page-part): a
 * script that doesn't arrive then costs the page that part, not the whole tool.
 */
const SRC = path.resolve(__dirname, "../../src");

/** Not through part(), each with its reason. */
const OWN_WAY = new Set([
  // AmrBoundary (components/layout/amr-boundary) stands his plate in for him.
  "components/layout/app-shell.tsx MascotAssistant",
]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return files(full);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [full] : [];
  });
}

describe("parts loaded late", () => {
  it("all go through part()", () => {
    const bare: string[] = [];
    let seen = 0;
    for (const file of files(SRC)) {
      const text = readFileSync(file, "utf8");
      if (!/^import dynamic from "next\/dynamic";/m.test(text)) continue;
      const name = path.relative(SRC, file).split(path.sep).join("/");
      // The calls themselves: "= dynamic(" or "return dynamic(", never one in a comment.
      for (const m of Array.from(
        text.matchAll(
          /^[^/*\n]*?(?:const (\w+)[^=\n]*= |return )dynamic(?:<[^\n(]*>)?\(\s*(part\()?/gm
        )
      )) {
        seen++;
        const call = `${name} ${m[1] ?? "?"}`;
        if (!m[2] && !OWN_WAY.has(call)) bare.push(call);
      }
    }
    expect(seen).toBeGreaterThan(200);
    expect(bare).toEqual([]);
  });
});
