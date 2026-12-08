// @vitest-environment node
/**
 * Know Each Other's trademark fallbacks stay one field each (Decisions D4
 * and D7): "Personal maps" may become "Life maps", and "Guess the teammate"
 * another name, by changing `KNOW_PART_NAMES` / `KNOW_PART_HEADINGS` or
 * `KNOW_GAME_NAME` in credit.ts. So no other source file of the tool (its
 * page, its lib, its copyable prompts) spells either name out in code;
 * comments may. The tabs read the names from there.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  KNOW_GAME_NAME,
  KNOW_PART_HEADINGS,
  KNOW_PART_NAMES,
  partInSentence,
} from "@/lib/know-each-other/credit";
import { knowEachOtherNextSteps } from "@/lib/know-each-other/next-step";
import { generateKnowEachOtherPrompts } from "@/lib/ai-prompts/know-each-other";
import { MANUAL_PROMPTS, MAP_BRANCHES } from "@/lib/know-each-other/prompts";
import type { KnowProfile } from "@/lib/stores/workspace-types";

const ROOT = process.cwd();
const sources = [
  ...["src/app/(tools)/know-each-other", "src/lib/know-each-other"].flatMap((dir) =>
    readdirSync(path.join(ROOT, dir))
      .filter((f) => /\.tsx?$/.test(f) && f !== "credit.ts")
      .map((f) => path.join(dir, f))
  ),
  "src/lib/ai-prompts/know-each-other.ts",
];

/** The file's code with its comments taken out (no file here holds "//" in a string). */
const code = (file: string) =>
  readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

describe("Know Each Other's part names", () => {
  it.each(sources)("%s never spells out a trademark-pending name", (file) => {
    const text = code(file);
    expect(text).not.toMatch(/personal maps?/i);
    expect(text).not.toMatch(/guess the teammate/i);
  });

  it("reads them from credit.ts, in a sentence too", () => {
    expect(KNOW_PART_NAMES.map).toBe("Personal maps");
    expect(partInSentence(KNOW_PART_HEADINGS.map)).toBe("personal map");
    const [session] = generateKnowEachOtherPrompts({
      teamSize: 3,
      people: 3,
      manual: MANUAL_PROMPTS,
      map: MAP_BRANCHES,
    });
    expect(session.prompt).toContain("share their user manuals and personal maps");
    const fact = (id: string): KnowProfile => ({
      id,
      name: id,
      facts: [{ id: `${id}-f`, text: "A fact" }],
      createdAt: "2026-11-20T09:00:00.000Z",
      updatedAt: "2026-11-20T09:00:00.000Z",
    });
    const steps = knowEachOtherNextSteps({
      profiles: [fact("know_a"), fact("know_b"), fact("know_c")],
      members: [],
    });
    expect(steps.map((s) => s.label)).toContain(`Play ${KNOW_GAME_NAME}`);
  });
});
