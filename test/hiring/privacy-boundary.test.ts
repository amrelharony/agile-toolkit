// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { generateHiringKitPrompts } from "@/lib/ai-prompts/hiring-kit";
import { hiringDraftQuestionsTask, hiringReviewQuestionsTask } from "@/lib/ai/tasks/hiring-kit";
import { draftQuestionsInput, reviewQuestionsInput } from "@/lib/ai/tasks/hiring-kit.lite";
import { buildExample } from "@/app/(tools)/hiring-kit/example";
import type { HiringPlan } from "@/lib/stores/workspace-types";

/**
 * The Hiring Kit's candidates stay on its page (the tools plan's phase 3,
 * P3.6): only the kit's page folder and the candidate folder itself import
 * lib/hiring/candidates; no action file or API route names the candidate
 * store's key; no AI task's input has a candidate, scorecard, evidence,
 * interviewer or decision field; and neither the copyable prompts nor the
 * AI inputs built from a plan carry an interviewer's name.
 */

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const CANDIDATES = join(SRC, "lib", "hiring", "candidates");
const ALLOWED = [join(SRC, "app", "(tools)", "hiring-kit"), CANDIDATES];

const rel = (p: string) => relative(ROOT, p).split(sep).join("/");

function files(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "_generated" && e.name !== "node_modules") files(p, out);
    } else if (/\.(tsx?|mts|mjs|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Every module specifier a file imports, re-exports or loads dynamically. */
function specifiers(text: string): string[] {
  const out: string[] = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) out.push(m[1]);
  return out;
}

/** Where a specifier points inside src, or null for a package. */
function target(from: string, spec: string): string | null {
  if (spec.startsWith("@/")) return join(SRC, spec.slice(2));
  if (spec.startsWith(".")) return resolve(dirname(from), spec);
  return null;
}

const inside = (p: string, dir: string) => p === dir || p.startsWith(dir + sep);

describe("the candidate store stays on the Hiring Kit's page", () => {
  const all = files(SRC);

  it("is imported only by the kit's page folder and the candidate folder", () => {
    const offenders = all.filter((f) => {
      if (ALLOWED.some((d) => inside(f, d))) return false;
      const text = readFileSync(f, "utf8");
      return specifiers(text).some((s) => {
        const t = target(f, s);
        return t !== null && inside(t, CANDIDATES);
      });
    });
    expect(offenders.map(rel)).toEqual([]);
  });

  it("is never named by an action file or an API route", () => {
    const scanned = all.filter(
      (f) => inside(f, join(SRC, "lib", "actions")) || inside(f, join(SRC, "app", "api"))
    );
    expect(scanned.length).toBeGreaterThan(10);
    const offenders = scanned.filter((f) => readFileSync(f, "utf8").includes("hiring-candidates"));
    expect(offenders.map(rel)).toEqual([]);
  });

  it("is never named by the AI tasks or the copyable prompts", () => {
    for (const f of [
      "src/lib/ai/tasks/hiring-kit.ts",
      "src/lib/ai/tasks/hiring-kit.lite.ts",
      "src/lib/ai/tasks/hiring-kit.server.ts",
      "src/lib/ai-prompts/hiring-kit.ts",
    ]) {
      const text = readFileSync(join(ROOT, f), "utf8");
      expect(text, f).not.toContain("hiring-candidates");
      expect(text, f).not.toMatch(/hiring\/candidates/);
    }
  });
});

describe("no AI input holds candidate data", () => {
  /** Every property name in a JSON Schema, at any depth. */
  function keys(schema: unknown, out = new Set<string>()): Set<string> {
    if (Array.isArray(schema)) for (const s of schema) keys(s, out);
    else if (schema && typeof schema === "object") {
      for (const [k, v] of Object.entries(schema)) {
        if (k === "properties" && v && typeof v === "object") {
          for (const name of Object.keys(v)) out.add(name);
        }
        keys(v, out);
      }
    }
    return out;
  }
  const PEOPLE = /candidate|scorecard|evidence|interviewer|decision|score|label|note/i;

  it.each([
    ["draft_questions", hiringDraftQuestionsTask],
    ["review_questions", hiringReviewQuestionsTask],
  ])("%s takes no candidate field", (_name, task) => {
    const names = Array.from(keys(z.toJSONSchema(task.input as z.ZodType)));
    expect(names.length).toBeGreaterThan(1);
    expect(names.filter((n) => PEOPLE.test(n))).toEqual([]);
  });

  it("builds inputs and prompts from a plan without the interviewers' names", () => {
    const [example] = buildExample(new Date("2026-11-30T09:00:00.000Z"));
    const planted: HiringPlan = {
      ...example,
      stages: example.stages.map((s, i) => ({
        ...s,
        interviewers: [`Zanzibar Quill ${i}`, `Ottoline Brack ${i}`],
      })),
    };
    const texts = [
      ...generateHiringKitPrompts(planted).map((p) => p.prompt),
      JSON.stringify(draftQuestionsInput(planted, planted.competencies[0])),
      JSON.stringify(reviewQuestionsInput(planted)),
    ];
    for (const t of texts) {
      expect(t).not.toMatch(/Zanzibar|Ottoline/);
    }
  });
});
