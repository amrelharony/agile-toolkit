/**
 * The pictures of choices (lib/ink/drawings/options): one file a tool, or a
 * folder of components several tools share, on a 48-unit square, drawn small.
 * They follow the same laws as the spot drawings: plain path data, theme tones
 * only, and a budget, since a tool's page carries its own set.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tools } from "@/lib/constants/tools";
import { INK_TONES, OPTION_VIEWBOX, type InkDrawing } from "@/lib/ink/types";

const DIR = path.join(process.cwd(), "src/lib/ink/drawings/options");
const FILES = readdirSync(DIR).filter((f) => f.endsWith(".ts"));
const SETS = FILES.map((f) => path.basename(f, ".ts"));
/** Sets that several tools draw their panes from. */
const SHARED = ["matrix", "signs", "stickers"];

const isDrawing = (v: unknown): v is InkDrawing =>
  typeof v === "object" && v !== null && "strokes" in v && "viewBox" in v;

/** A set may export single drawings, or a list or a record of them by choice. */
async function drawingsIn(file: string): Promise<InkDrawing[]> {
  const exports: Record<string, unknown> = await import(
    `../../src/lib/ink/drawings/options/${file}.ts`
  );
  const drawings = Object.values(exports).flatMap((v) =>
    isDrawing(v)
      ? [v]
      : typeof v === "object" && v !== null
        ? Object.values(v).filter(isDrawing)
        : []
  );
  return Array.from(new Set(drawings));
}

/** Every source file under `dir`, with forward slashes. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(`${dir}/${e.name}`)
      : /\.tsx?$/.test(e.name)
        ? [`${dir}/${e.name}`]
        : []
  );
}

/** The name of every folder under `dir`, at any depth. */
function folders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? [e.name, ...folders(`${dir}/${e.name}`)] : []
  );
}

const PATH = /^M[\d.\s,MLHVQTCSAZmlhvqtcsaz-]+$/;
const bytes = (d: InkDrawing) =>
  d.strokes.reduce((n, s) => n + s.d.length + (s.fillD?.length ?? 0), 0);

describe("pictures of choices", () => {
  it.each(SETS)("%s keeps to the pen and its budget", async (set) => {
    const drawings = await drawingsIn(set);
    expect(drawings.length, "a set with no drawings in it").toBeGreaterThan(0);
    const names = drawings.map((d) => d.name);
    expect(new Set(names).size, "two drawings share a name").toBe(names.length);
    for (const d of drawings) {
      expect(d.viewBox, d.name).toBe(OPTION_VIEWBOX);
      expect(d.strokes.length, d.name).toBeLessThanOrEqual(16);
      expect(bytes(d), d.name).toBeLessThanOrEqual(1230);
      for (const s of d.strokes) {
        expect(s.d, d.name).toMatch(PATH);
        if (s.fillD) expect(s.fillD, d.name).toMatch(PATH);
        for (const tone of [s.tone, s.fill]) if (tone) expect(INK_TONES).toContain(tone);
      }
      expect(JSON.stringify(d), d.name).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });

  it("belongs to one tool, page or folder of components, and is imported there only", () => {
    const routes = new Map(tools.map((t) => [t.id, `src/app/(tools)${t.path}/`]));
    const homes = [
      ...folders("src/components"),
      ...folders("src/app/settings"),
      ...folders("src/app/(meta)"),
    ];
    // A tool may keep a part's pictures apart, in `<tool>-<part>.ts`, so its page needn't load them all.
    const ownerOf = (set: string) =>
      Array.from(routes.keys())
        .filter((id) => set === id || set.startsWith(`${id}-`))
        .sort((a, b) => b.length - a.length)[0];
    const outside = SETS.filter((f) => !SHARED.includes(f) && !ownerOf(f) && !homes.includes(f));
    expect(outside, "name the file after its tool's id, or its page's or parts' folder").toEqual(
      []
    );
    const strays: string[] = [];
    for (const file of sourceFiles("src")) {
      const text = readFileSync(file, "utf8");
      for (const m of Array.from(text.matchAll(/ink\/drawings\/options\/([\w-]+)"/g))) {
        const id = m[1];
        if (SHARED.includes(id) || file.startsWith(routes.get(ownerOf(id) ?? "") ?? "?")) continue;
        // A tool's own parts may live in components/ or lib/ under its name.
        if (new RegExp(`/${id}(?:[/.-]|$)`).test(file)) continue;
        strays.push(`${file} imports ${id}`);
      }
    }
    expect(strays).toEqual([]);
  });

  it("carries no hex, and imports no other set but a shared one", () => {
    for (const f of FILES) {
      const text = readFileSync(path.join(DIR, f), "utf8");
      expect(text, f).not.toMatch(/#[0-9a-f]{6}\b/i);
      const others = Array.from(
        text.matchAll(/from "(?:\.\/|@\/lib\/ink\/drawings\/options\/)([\w-]+)"/g),
        (m) => m[1]
      );
      expect(
        others.filter((id) => !SHARED.includes(id)),
        f
      ).toEqual([]);
    }
  });
});
