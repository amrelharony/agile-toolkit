/**
 * "Nothing anyone sends in the room goes to an AI service"
 * (QUIZ_ROOM_CONSENT_TEXT). The owner keeps AI while hosting, so the claim
 * rests on what the quiz room's files import: none of the files a game,
 * its views or its room reach imports the AI kit.
 *
 * Scanned: src/lib/realtime/quiz-room/**, src/components/collab/quiz-room/**,
 * src/components/quiz/** and src/lib/quiz/{game,score,result,practice,live}.ts.
 * (bank.ts and drafts.ts aren't room files: Quiz's draft task reads a quiz's
 * own questions, never a room's answers.) A folder that doesn't exist yet
 * scans as empty.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

const DIRS = [
  "src/lib/realtime/quiz-room",
  "src/components/collab/quiz-room",
  "src/components/quiz",
];
const FILES = ["game", "score", "result", "practice", "live"].map((f) => `src/lib/quiz/${f}.ts`);

function walk(dir: string): string[] {
  const abs = path.join(ROOT, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (statSync(path.join(ROOT, rel)).isDirectory()) return walk(rel);
    return /\.(ts|tsx)$/.test(name) ? [rel] : [];
  });
}

const AI_IMPORT = /(?:from\s+|import\s*\(\s*)["'](?:@\/lib\/ai|@\/components\/ai)(?:\/[^"']*)?["']/;

describe("no AI in the quiz room", () => {
  const files = [...DIRS.flatMap(walk), ...FILES];

  it("scans the quiz views and the game's own modules", () => {
    for (const f of FILES) expect(existsSync(path.join(ROOT, f))).toBe(true);
    expect(files.some((f) => f.startsWith("src/components/quiz/"))).toBe(true);
  });

  it.each(files)("%s imports no AI module", (file) => {
    const src = readFileSync(path.join(ROOT, file), "utf8");
    expect(src).not.toMatch(AI_IMPORT);
  });

  it("would catch one", () => {
    expect('import { AiButton } from "@/components/ai";').toMatch(AI_IMPORT);
    expect('const m = await import("@/lib/ai/tasks/quiz.lite");').toMatch(AI_IMPORT);
    expect('import { x } from "@/lib/air-quality";').not.toMatch(AI_IMPORT);
  });
});
