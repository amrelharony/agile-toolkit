/**
 * The Release Planner's own settings, persisted per browser under
 * "agile-toolkit:release-planner" (nothing else reads them: the scope and
 * the velocities it forecasts from live in the workspace).
 *
 * Version 1 changed three things, and `migrateLegacyConfig` reads every
 * version-0 config into the new shape:
 *
 *   - The starter values (a 120-point backlog and the velocities
 *     "18, 22, 19, 25, 21, 17, 23, 20") looked like real data. A config that
 *     still holds every starter value was never filled in, so it loads as
 *     empty; the starter list alone is dropped from any config.
 *   - "Scope buffer %" and the "Scope sensitivity" slider compounded the
 *     same idea. They are one "expected scope change %" now; an old config
 *     gets the two combined, so its forecast doesn't move.
 *   - The sprint length follows the team's cadence until one is typed. The
 *     old fixed 14 was the default rather than a choice, so it is dropped;
 *     any other length is kept.
 */

import { readScenarios, type Scenario } from "./scenarios";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { otherTabsFollower } from "@/lib/stores/follow-other-tabs";
import { safeJSONStorage } from "@/lib/stores/safe-storage";
import { isExampleId } from "@/components/tool-frame/example-data";
import type { ScopeSource } from "./scope-source";
import {
  SPRINT_WINDOWS,
  isStarterVelocityInput,
  type SprintWindow,
  type VelocitySource,
} from "./velocity-source";
import {
  FEATURE_ITEMS_MAX,
  FEATURES_MAX,
  THROUGHPUT_WINDOWS,
  type ThroughputWindow,
} from "@/lib/sprints/throughput-forecast";
import {
  FEATURE_NAME_MAX,
  type ForecastMode,
  type ItemsSource,
  type ReleaseFeature,
  type ThroughputSource,
} from "./throughput";

export interface ReleasePlannerConfig {
  /** Where the scope comes from. Unset until picked: see `resolveScopeSource`. */
  scopeSource?: ScopeSource;
  /** The story-map slice to plan, when the scope comes from one. */
  sliceId?: string;
  /** Typed scope in points; null until typed. (Version 0's "Backlog size".) */
  backlogSize: number | null;
  /** Expected growth (+) or cut (−) of the scope by release, in percent; null: none. */
  scopeChangePct: number | null;
  /** Where velocities come from. Unset until picked: see `resolveVelocitySource`. */
  velocitySource?: VelocitySource;
  /** Typed velocities, oldest first: points completed per sprint. */
  velocityInput: string;
  /** How many finished sprints to replay; absent: the last 10 (DEFAULT_SPRINT_WINDOW). */
  velocityWindow?: SprintWindow;
  /** Calendar days per sprint; null follows the team's ceremony cadence. */
  sprintLengthDays: number | null;
  /** First day to plan from (YYYY-MM-DD). Empty, or passed: with the next sprint, else today. */
  startDate: string;
  /** The date stakeholders ask about (YYYY-MM-DD); empty until picked. */
  targetDate: string;
  /**
   * Version 0's target, in sprints from the start ("" or a number). Read
   * only while no target date is set, so an old target still shows.
   */
  sprintsToReleaseTarget?: string;
  /** Set while the example is loaded (an `example-` id). */
  example?: string;
  /**
   * What the example's fields held before it loaded, so "Clear example"
   * puts back a target date or scope change the user had already set
   * instead of blanking it. Only kept while `example` is set.
   */
  beforeExample?: ExampleFields;

  /* The "count items" mode (./throughput). Each field is absent until set. */

  /** "items" forecasts by items finished a week; absent: story points and velocity. */
  mode?: Extract<ForecastMode, "items">;
  /** Where the weekly throughput comes from. Unset until picked: see `resolveThroughputSource`. */
  throughputSource?: ThroughputSource;
  /** Typed items finished per week, oldest first. */
  throughputInput?: string;
  /** How many complete weeks of a board's history to replay. */
  throughputWeeks?: ThroughputWindow;
  /** Where the items left come from. Unset until picked: see `resolveItemsSource`. */
  itemsSource?: ItemsSource;
  /** Typed items left. */
  itemsCount?: number;
  /** The features in order, for the cut line. */
  features?: ReleaseFeature[];
  /** Read-only, local forecasts, retained through full backup and restore. */
  scenarios?: Scenario[];
}

/** The fields the example fills in (see example.ts). */
export const EXAMPLE_FIELDS = [
  "scopeSource",
  "backlogSize",
  "scopeChangePct",
  "velocitySource",
  "velocityInput",
  "targetDate",
  "throughputSource",
  "throughputInput",
  "itemsSource",
  "itemsCount",
  "features",
] as const;

export type ExampleFields = Pick<ReleasePlannerConfig, (typeof EXAMPLE_FIELDS)[number]>;

/** The example's fields of `config`, as they are now. */
export function pickExampleFields(config: ReleasePlannerConfig): ExampleFields {
  const picked: Partial<ExampleFields> = {};
  for (const key of EXAMPLE_FIELDS) {
    if (config[key] !== undefined) Object.assign(picked, { [key]: config[key] });
  }
  return picked as ExampleFields;
}

export const EMPTY_CONFIG: ReleasePlannerConfig = {
  backlogSize: null,
  scopeChangePct: null,
  velocityInput: "",
  sprintLengthDays: null,
  startDate: "",
  targetDate: "",
};

/** True when the config holds nothing the user entered (Reset has nothing to do). */
export function isEmptyConfig(c: ReleasePlannerConfig): boolean {
  return (
    c.scopeSource === undefined &&
    c.sliceId === undefined &&
    c.backlogSize === null &&
    c.scopeChangePct === null &&
    c.velocitySource === undefined &&
    c.velocityInput.trim() === "" &&
    c.velocityWindow === undefined &&
    c.sprintLengthDays === null &&
    c.startDate === "" &&
    c.targetDate === "" &&
    !c.sprintsToReleaseTarget &&
    c.example === undefined &&
    c.mode === undefined &&
    c.throughputSource === undefined &&
    !c.throughputInput?.trim() &&
    c.throughputWeeks === undefined &&
    c.itemsSource === undefined &&
    c.itemsCount === undefined &&
    !c.scenarios?.length &&
    !c.features?.length
  );
}

const THROUGHPUT_SOURCES: readonly ThroughputSource[] = ["stories", "cards", "typed"];

/** The stored features that are features: an id, a name, and an item count or an epic. */
function normalizeFeatures(raw: unknown): ReleaseFeature[] {
  if (!Array.isArray(raw)) return [];
  const out: ReleaseFeature[] = [];
  const seen = new Set<string>();
  for (const f of raw as unknown[]) {
    if (!f || typeof f !== "object") continue;
    const r = f as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id || seen.has(r.id)) continue;
    const name = typeof r.name === "string" ? r.name.slice(0, FEATURE_NAME_MAX) : "";
    const items =
      typeof r.items === "number" &&
      Number.isInteger(r.items) &&
      r.items >= 0 &&
      r.items <= FEATURE_ITEMS_MAX
        ? r.items
        : undefined;
    const epicId = typeof r.epicId === "string" && r.epicId ? r.epicId : undefined;
    if (items === undefined && !epicId) continue;
    seen.add(r.id);
    out.push({
      id: r.id,
      name,
      ...(items !== undefined ? { items } : {}),
      ...(epicId ? { epicId } : {}),
    });
    if (out.length >= FEATURES_MAX) break;
  }
  return out;
}

/** The "count items" fields of a stored config, each kept only when it is valid. */
function normalizeItemsFields(r: Record<string, unknown>): Partial<ReleasePlannerConfig> {
  const out: Partial<ReleasePlannerConfig> = {};
  // Points is the default, so only the items mode is stored.
  if (r.mode === "items") out.mode = "items";
  if (THROUGHPUT_SOURCES.includes(r.throughputSource as ThroughputSource)) {
    out.throughputSource = r.throughputSource as ThroughputSource;
  }
  if (typeof r.throughputInput === "string" && r.throughputInput.trim()) {
    out.throughputInput = r.throughputInput;
  }
  if (THROUGHPUT_WINDOWS.includes(r.throughputWeeks as ThroughputWindow)) {
    out.throughputWeeks = r.throughputWeeks as ThroughputWindow;
  }
  if (r.itemsSource === "backlog" || r.itemsSource === "typed") out.itemsSource = r.itemsSource;
  const count = finite(r.itemsCount);
  if (count !== null && Number.isInteger(count) && count >= 1 && count <= 100_000) {
    out.itemsCount = count;
  }
  const features = normalizeFeatures(r.features);
  if (features.length > 0) out.features = features;
  return out;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const SCOPE_SOURCES: readonly ScopeSource[] = ["backlog", "slice", "typed"];

const finite = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const isoOrEmpty = (v: unknown): string => (typeof v === "string" && ISO_DAY.test(v) ? v : "");

/** A usable version-1 config from whatever was stored (hand edits, older clients). */
export function normalizeConfig(raw: unknown): ReleasePlannerConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const size = finite(r.backlogSize);
  const length = finite(r.sprintLengthDays);
  const config: ReleasePlannerConfig = {
    backlogSize: size !== null && size > 0 ? size : null,
    scopeChangePct: finite(r.scopeChangePct),
    velocityInput: text(r.velocityInput),
    sprintLengthDays: length !== null && Number.isInteger(length) && length >= 1 ? length : null,
    startDate: isoOrEmpty(r.startDate),
    targetDate: isoOrEmpty(r.targetDate),
  };
  if (SCOPE_SOURCES.includes(r.scopeSource as ScopeSource)) {
    config.scopeSource = r.scopeSource as ScopeSource;
  }
  if (typeof r.sliceId === "string" && r.sliceId) config.sliceId = r.sliceId;
  if (r.velocitySource === "manual" || r.velocitySource === "sprints") {
    config.velocitySource = r.velocitySource;
  }
  if (
    r.velocityWindow === "all" ||
    r.velocityWindow === "change" ||
    SPRINT_WINDOWS.some((w) => w === r.velocityWindow)
  ) {
    config.velocityWindow = r.velocityWindow as SprintWindow;
  }
  const target = text(r.sprintsToReleaseTarget).trim();
  if (target) config.sprintsToReleaseTarget = target;
  Object.assign(config, normalizeItemsFields(r));
  const scenarios = readScenarios(r.scenarios);
  if (scenarios.length) config.scenarios = scenarios;
  if (typeof r.example === "string" && isExampleId(r.example)) {
    config.example = r.example;
    if (r.beforeExample && typeof r.beforeExample === "object") {
      config.beforeExample = pickExampleFields(normalizeConfig(r.beforeExample));
    }
  }
  return config;
}

/** Version 0's starter backlog size. */
const LEGACY_STARTER_BACKLOG = 120;
/** Version 0's starter scope buffer, in percent. */
const LEGACY_STARTER_BUFFER = 10;
/** Version 0's fixed sprint length. */
const LEGACY_DEFAULT_LENGTH = 14;

/** A version-0 value still at its starter value (or missing: an older save). */
const atStarter = (v: unknown, starter: unknown) => v === undefined || v === starter;

/** Version 0's buffer and adjustment as one change: (1 + b)(1 + a) − 1, to one decimal. */
export function combineScopeChange(bufferPct: unknown, adjustmentPct: unknown): number {
  const b = finite(bufferPct) ?? 0;
  const a = finite(adjustmentPct) ?? 0;
  const combined = ((1 + b / 100) * (1 + a / 100) - 1) * 100;
  return Math.round(combined * 10) / 10;
}

/** A version-0 config in the version-1 shape (see the header for the rules). */
export function migrateLegacyConfig(raw: unknown): ReleasePlannerConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Never filled in: every field still holds its starter value. The old
  // velocity box kept the starter numbers whenever velocities came from
  // sprints, so "120 and the starter list" alone isn't enough: a changed
  // buffer, length, start or target means the 120 was planned with, and
  // the config (buffer included) keeps the forecast it had.
  const untouched =
    r.backlogSize === LEGACY_STARTER_BACKLOG &&
    isStarterVelocityInput(text(r.velocityInput)) &&
    atStarter(r.scopeBuffer, LEGACY_STARTER_BUFFER) &&
    atStarter(r.scopeAdjustment, 0) &&
    atStarter(r.sprintLengthDays, LEGACY_DEFAULT_LENGTH) &&
    !text(r.startDate) &&
    !text(r.sprintsToReleaseTarget).trim();
  const change = untouched ? 0 : combineScopeChange(r.scopeBuffer, r.scopeAdjustment);
  return normalizeConfig({
    ...r,
    backlogSize: untouched ? null : r.backlogSize,
    // The starter list was never the user's; an emptied box reads the same.
    velocityInput: isStarterVelocityInput(text(r.velocityInput)) ? "" : r.velocityInput,
    scopeChangePct: change === 0 ? null : change,
    sprintLengthDays: r.sprintLengthDays === LEGACY_DEFAULT_LENGTH ? null : r.sprintLengthDays,
  });
}

interface ReleasePlannerStore {
  config: ReleasePlannerConfig;
  updateConfig: (updates: Partial<ReleasePlannerConfig>) => void;
  /** Replace the whole config (Reset's Undo, Clear example). */
  setConfig: (config: ReleasePlannerConfig) => void;
  reset: () => void;
}

export const RELEASE_PLANNER_STORAGE_KEY = "agile-toolkit:release-planner";

// What another tab saves is taken here too, or this tab's next edit would put
// its older copy back over it.
const otherTabs = otherTabsFollower(RELEASE_PLANNER_STORAGE_KEY);

export const useReleasePlannerStore = create<ReleasePlannerStore>()(
  persist(
    (set) => ({
      config: EMPTY_CONFIG,
      updateConfig: (updates) => set((s) => ({ config: { ...s.config, ...updates } })),
      setConfig: (config) => set({ config }),
      reset: () => set({ config: EMPTY_CONFIG }),
    }),
    {
      name: RELEASE_PLANNER_STORAGE_KEY,
      storage: safeJSONStorage("release-planner", otherTabs),
      version: 1,
      partialize: (s) => ({ config: s.config }),
      migrate: (persisted, version) => {
        const config = (persisted as { config?: unknown } | null)?.config;
        return { config: version < 1 ? migrateLegacyConfig(config) : normalizeConfig(config) };
      },
      merge: (persisted, current) => ({
        ...current,
        config: normalizeConfig((persisted as { config?: unknown } | null)?.config),
      }),
    }
  )
);

otherTabs.follow(useReleasePlannerStore);
