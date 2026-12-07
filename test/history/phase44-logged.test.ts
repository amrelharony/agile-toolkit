// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as CATALOGS from "@/lib/history/event-actions";

/**
 * Every history name of the tools plan's phase 3 is logged somewhere in src
 * once its tool has landed: a name no page logs is a history event the tool
 * can never produce, which history filters, the mascot and insights would
 * then carry as dead weight (Phase 2's lesson). The base's stub pages log
 * nothing, so both lists start empty; the lead appends each new tool's
 * catalog, or an addition's keys, at that tool's landing.
 */

/** The new tools' catalogs, every name of each to be logged (appended at each landing). */
const NEW_TOOL_CATALOGS: readonly string[] = [
  "FEEDBACK_STUDIO_ACTIONS", // P3.3
  "COACHING_STUDIO_ACTIONS", // P3.2
  "TEAM_ASSESSMENTS_ACTIONS", // P3.1
  "KNOW_EACH_OTHER_ACTIONS", // P3.4
  "TRAINING_PLANNER_ACTIONS", // P3.6a
  "COMMUNITY_OF_PRACTICE_ACTIONS", // P3.6a
  "SCRUM_GUIDE_ACTIONS", // P3.5a
  "HIRING_KIT_ACTIONS", // P3.6b
  "MANAGEMENT_KIT_ACTIONS", // P3.7
  "SM_GROWTH_ACTIONS", // P3.5b
  "QUIZ_ACTIONS", // P3.5a and P3.5b
  "OPEN_SPACE_ACTIONS", // P3.8b
  "TEAM_TOPOLOGIES_ACTIONS", // P3.10a
  "RETEAMING_ACTIONS", // P3.10a
  "MEDDLERS_ACTIONS", // P3.10a
  "FLOW_GAMES_ACTIONS", // P3.9a
];

/** The names phase 3 adds to existing tools' catalogs, by catalog and key (appended at each landing). */
const ADDED_NAMES: readonly [catalog: string, key: string][] = [
  ["BUY_FEATURE_ACTIONS", "PRODUCT_GAME_STARTED"], // P3.8c
  ["BUY_FEATURE_ACTIONS", "PRODUCT_GAME_REMOVED"], // P3.8c
  ["BUY_FEATURE_ACTIONS", "PRODUCT_ITEMS_COLLECTED"], // P3.8c
  ["BUY_FEATURE_ACTIONS", "LEAF_MOVED"], // P3.8c
  ["BUY_FEATURE_ACTIONS", "THEMES_ACCEPTED"], // P3.8c
  ["BUY_FEATURE_ACTIONS", "PRODUCT_ITEM_SENT"], // P3.8c
  ["BUY_FEATURE_ACTIONS", "PRODUCT_GAME_FINISHED"], // P3.8c
  ["ADKAR_ACTIONS", "KOTTER_STEP_SET"], // P3.10c
  ["ADKAR_ACTIONS", "LEAN_ITEM_ADDED"], // P3.10c
  ["ADKAR_ACTIONS", "LEAN_ITEM_REMOVED"], // P3.10c
  ["ADKAR_ACTIONS", "LEAN_ITEMS_DRAFTED"], // P3.10c
  ["ADKAR_ACTIONS", "EXPERIMENT_MOVED"], // P3.10c
  ["ADKAR_ACTIONS", "CURVE_SET"], // P3.10c
  ["ADKAR_ACTIONS", "CURVE_COLLECTED"], // P3.10c
  ["KUDOS_ACTIONS", "SCREEN_SHOWN"], // P3.10c
  ["RETRO_ACTIONS", "TEAMS_SET"], // P3.10b
  ["RETRO_ACTIONS", "TEAM_ITEMS_ADDED"], // P3.10b
  ["RETRO_ACTIONS", "CARD_TEAM_SET"], // P3.10b
  ["RETRO_ACTIONS", "THEMES_ADDED"], // P3.10b
  ["REFINEMENT_ACTIONS", "SESSION_STARTED"], // P3.10b
  ["REFINEMENT_ACTIONS", "TEAM_PICKED"], // P3.10b
  ["REFINEMENT_ACTIONS", "TEAMS_SUGGESTED"], // P3.10b
  ["REFINEMENT_ACTIONS", "DEPENDENCY_SENT"], // P3.10b
  ["REFINEMENT_ACTIONS", "SESSION_ENDED"], // P3.10b
  ["REFINEMENT_ACTIONS", "SESSION_REMOVED"], // P3.10b
  ["LIBERATING_STRUCTURES_ACTIONS", "INVITE_ACCEPTED"], // P3.8a
  ["LIBERATING_STRUCTURES_ACTIONS", "RUN_STARTED"], // P3.8a
  ["LIBERATING_STRUCTURES_ACTIONS", "RUN_REMOVED"], // P3.8a
  ["LIBERATING_STRUCTURES_ACTIONS", "ITEMS_COLLECTED"], // P3.8a
  ["LIBERATING_STRUCTURES_ACTIONS", "VOTES_SAVED"], // P3.8a
  ["LIBERATING_STRUCTURES_ACTIONS", "ITEM_SENT"], // P3.8a
  ["LIBERATING_STRUCTURES_ACTIONS", "RUN_DONE"], // P3.8a
  ["ICEBREAKER_ACTIONS", "GAME_STARTED"], // P3.9b
  ["ICEBREAKER_ACTIONS", "ROUND_SAVED"], // P3.9b
  ["ICEBREAKER_ACTIONS", "GAME_ENDED"], // P3.9b
  ["ICEBREAKER_ACTIONS", "DECK_LINES_ADDED"], // P3.9b
  ["ICEBREAKER_ACTIONS", "DECK_LINES_REMOVED"], // P3.9b
  ["ICEBREAKER_ACTIONS", "PLAY_LINK_SHARED"], // P3.9b
  ["ICEBREAKER_ACTIONS", "ESCAPE_FINISHED"], // P3.9b
];

const SRC = join(process.cwd(), "src");
const CATALOG_FILE = join(SRC, "lib/history/event-actions.ts");

/** Every source file's text, the catalog itself and the generated registry left out. */
function sources(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "_generated") sources(p, out);
    } else if (/\.tsx?$/.test(e.name) && p !== CATALOG_FILE) {
      out.push(readFileSync(p, "utf8"));
    }
  }
  return out;
}

const catalog = (name: string) =>
  (CATALOGS as unknown as Record<string, Record<string, string> | undefined>)[name];

/** Whether `catalog.key` is used somewhere in src. */
const logs = (all: string, name: string, key: string) =>
  new RegExp(`\\b${name}\\s*\\.\\s*${key}\\b`).test(all);

describe("the phase 3 history names", () => {
  const all = sources(SRC).join("\n");

  it("every name of each landed new tool's catalog is logged somewhere in src", () => {
    for (const name of NEW_TOOL_CATALOGS) {
      const actions = catalog(name);
      expect(actions, name).toBeDefined();
      const keys = Object.keys(actions ?? {});
      expect(keys.length, name).toBeGreaterThan(0);
      const unlogged = keys.filter((k) => !logs(all, name, k));
      expect(unlogged, name).toEqual([]);
    }
  });

  it("every landed addition to an existing tool's catalog is logged somewhere in src", () => {
    for (const [name, key] of ADDED_NAMES) {
      expect(catalog(name)?.[key], `${name}.${key}`).toBeDefined();
      expect(logs(all, name, key), `${name}.${key}`).toBe(true);
    }
  });
});
