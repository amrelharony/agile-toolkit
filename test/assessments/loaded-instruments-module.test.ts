/**
 * `useLoadedInstruments` and LIVE_PICKER_REASON live in their own module
 * (components/assessments/use-loaded-instruments), so the pages that need
 * only the checks or only the line (Team Types, SM Growth, Feedback
 * Studio's Ask tab, Team Assessments' pair and who-answers sections) don't
 * pull the InstrumentPicker's cards into their chunk. The picker module
 * still re-exports both, so Team Assessments, which shows the picker,
 * keeps one import.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as picker from "@/components/assessments/instrument-picker";
import * as loaded from "@/components/assessments/use-loaded-instruments";

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

/** The specifiers a module imports values from (type-only imports are erased). */
const valueImports = (src: string) =>
  Array.from(src.matchAll(/^import\s+(?!type\b)([^;]*?)\bfrom\s+["']([^"']+)["']/gm))
    .filter((m) => !/^\{\s*(?:type\s+[^,}]+,?\s*)+\}\s*$/.test(m[1].trim()))
    .map((m) => m[2]);

const HOOK_ONLY = [
  "src/app/(tools)/team-topologies/team-topologies-client.tsx",
  "src/app/(tools)/team-topologies/load-section.tsx",
  "src/app/(tools)/sm-growth/sm-growth-client.tsx",
  "src/app/(tools)/feedback-studio/ask-tab.tsx",
  "src/app/(tools)/team-assessments/pair-section.tsx",
  "src/app/(tools)/team-assessments/who-answers.tsx",
];

describe("the loaded-instruments module", () => {
  it("loads checks without the picker's UI", () => {
    const imports = valueImports(read("src/components/assessments/use-loaded-instruments.ts"));
    expect(imports.sort()).toEqual(["@/lib/assessments/catalog", "react"]);
  });

  it("is what the pages that only load checks or show the line import", () => {
    for (const file of HOOK_ONLY) {
      const imports = valueImports(read(file));
      expect(imports, file).toContain("@/components/assessments/use-loaded-instruments");
      expect(imports, file).not.toContain("@/components/assessments/instrument-picker");
    }
  });

  it("is re-exported by the picker, the same hook and line", () => {
    expect(picker.useLoadedInstruments).toBe(loaded.useLoadedInstruments);
    expect(picker.LIVE_PICKER_REASON).toBe(loaded.LIVE_PICKER_REASON);
    expect(loaded.LIVE_PICKER_REASON).toBe("End the live round to change this.");
  });
});
