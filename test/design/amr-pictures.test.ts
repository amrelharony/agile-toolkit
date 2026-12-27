// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AMR_PICTURE_H, type AmrPicture } from "@/lib/mascot/pictures/picture";
import spec from "../../docs/mascot/ux-sheets.json";

const ROOT = process.cwd();
const PICS = path.join(ROOT, "public/mascot/pics");
const MODULES = path.join(ROOT, "src/lib/mascot/pictures");

/** Every picture the spec asks for: the drawn sheets' slots and the frames cut from his packs. */
const ASKED = [...spec.sheets.flatMap((s) => s.slots), ...spec.frames];
const constant = (name: string) => `AMR_${name.toUpperCase().replaceAll("-", "_")}`;

const modules = import.meta.glob<Record<string, AmrPicture>>("../../src/lib/mascot/pictures/*.ts", {
  eager: true,
});
const picture = (name: string) =>
  modules[`../../src/lib/mascot/pictures/${name}.ts`]?.[constant(name)];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    if (at === MODULES) return [];
    return entry.isDirectory() ? sources(at) : /\.tsx?$/.test(entry.name) ? [at] : [];
  });
}

describe("Amr's screen pictures", () => {
  it("has one file and one module for each picture asked for, and no others", () => {
    const names = ASKED.map((s) => s.name).sort();
    expect(new Set(names).size).toBe(names.length);
    expect(
      readdirSync(MODULES)
        .filter((f) => f !== "picture.ts")
        .map((f) => f.replace(/\.ts$/, ""))
        .sort()
    ).toEqual(names);
    expect(
      readdirSync(PICS)
        .map((f) => f.replace(/\.[0-9a-f]{8}\.webp$/, ""))
        .sort()
    ).toEqual(names);
  });

  it.each(ASKED.map((s) => [s.name, s.alt] as const))(
    "%s: the spec's words, a small file under its own hash, at its real size",
    (name, alt) => {
      const pic = picture(name);
      expect(pic?.alt).toBe(alt);
      const bytes = readFileSync(path.join(ROOT, "public", pic!.src));
      // /mascot is cached for good, so a new drawing needs a new name.
      const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
      expect(pic!.src).toBe(`/mascot/pics/${name}.${hash}.webp`);
      expect(bytes.length).toBeLessThan(30 * 1024);
      // A transparent WebP's VP8X header: canvas size minus one, 24-bit LE.
      expect(bytes.subarray(12, 16).toString("ascii")).toBe("VP8X");
      expect(bytes.readUIntLE(24, 3) + 1).toBe(pic!.w);
      expect(bytes.readUIntLE(27, 3) + 1).toBe(AMR_PICTURE_H);
    }
  );

  it("shows every one of them somewhere", () => {
    const code = sources(path.join(ROOT, "src"))
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    const unused = ASKED.map((s) => s.name).filter((n) => !code.includes(`/pictures/${n}"`));
    expect(unused).toEqual([]);
  });
});
