import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every new object on the board comes from lib/create-object, which
 * stamps its maker (createdBy, createdByName) and gives it the tool's
 * remembered style. An object literal that starts at `version: 1`
 * anywhere else in the canvas app is a creation path that skips both:
 * this scan finds one.
 *
 * Allowed, and why:
 *   - lib/create-object.ts: the builders themselves.
 *   - lib/live-boards.ts and components/live-board-templates.tsx: a live
 *     board's containers and cards, laid out by its reconcile from the
 *     sprint or the story map. Nobody makes them by hand; they carry the
 *     board's data, not an author.
 */
const ROOT = path.resolve(__dirname, "../..");
const CANVAS = "src/app/(tools)/canvas";
const ALLOWED: readonly string[] = [
  `${CANVAS}/lib/create-object.ts`,
  `${CANVAS}/lib/live-boards.ts`,
  `${CANVAS}/components/live-board-templates.tsx`,
];
const NEW_OBJECT = /\bversion:\s*1\s*[,}]/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe("creating an object in the canvas app", () => {
  it("goes through lib/create-object", () => {
    const found: string[] = [];
    for (const file of walk(path.join(ROOT, CANVAS))) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (ALLOWED.includes(rel)) continue;
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          const t = line.trim();
          if (t.startsWith("//") || t.startsWith("*")) return;
          if (NEW_OBJECT.test(line)) found.push(`${rel}:${i + 1}: ${t}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("allows only files that exist (a renamed one would let a new path through)", () => {
    for (const rel of ALLOWED) {
      expect(statSync(path.join(ROOT, rel)).isFile(), rel).toBe(true);
    }
  });

  it("catches a literal that would skip the builders", () => {
    expect(NEW_OBJECT.test(`{ id, type: "sticky", version: 1, z }`)).toBe(true);
    expect(NEW_OBJECT.test(`{ ...o, version: 1 }`)).toBe(true);
    expect(NEW_OBJECT.test(`version: card.version + 1,`)).toBe(false);
    expect(NEW_OBJECT.test(`version: 12,`)).toBe(false);
  });
});
