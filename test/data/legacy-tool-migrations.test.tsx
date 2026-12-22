import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";

/**
 * The app-wide legacy mount moves the RACI tool's old local store into the
 * workspace without anyone opening the RACI page: once it is safe to write,
 * never over a workspace matrix, and a second run finds nothing to do.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  })
);
const migrationMode = vi.hoisted(() => ({ value: "local" as string }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/data/use-legacy-migration-mode", () => ({
  useLegacyMigrationMode: (found: boolean) => (found ? migrationMode.value : "off"),
}));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuthOptional: () => ({ user: null }),
}));

import { LegacyToolMigrations } from "@/components/data/legacy-tool-migrations";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { RACI_ID, RACI_LEGACY_KEY } from "@/lib/raci/model";
import * as model from "@/lib/raci/model";
import * as legacyKey from "@/lib/raci/legacy-key";
import type { RaciMatrix } from "@/lib/stores/workspace-types";
import { LEGACY_IMPEDIMENTS_KEY } from "@/lib/impediments/legacy-key";

/** The old zustand persist blob: the default roles and activities, with `cells` assigned. */
const legacy = (cells: Record<string, Record<string, string>>) =>
  JSON.stringify({
    state: {
      roles: ["Product Owner", "Scrum Master", "Dev Team"].map((name, i) => ({
        id: `default:role-${i}`,
        name,
      })),
      activities: ["Backlog Refinement", "Sprint Planning", "Daily Standup"].map((name, i) => ({
        id: `default:act-${i}`,
        name,
      })),
      matrix: cells,
    },
    version: 0,
  });

const stored = () => useWorkspaceStore.getState().raciMatrices?.find((d) => d.id === RACI_ID);

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  window.localStorage.clear();
  toastSpy.success.mockClear();
  toastSpy.warning.mockClear();
  migrationMode.value = "local";
});

afterEach(() => window.localStorage.clear());

describe("LegacyToolMigrations: the old impediments store", () => {
  it("warns when it can't be read", async () => {
    // Review of DATA-10: it was backed up and removed without a word.
    window.localStorage.setItem(LEGACY_IMPEDIMENTS_KEY, "{not json");
    render(<LegacyToolMigrations />);
    await waitFor(() => expect(toastSpy.warning).toHaveBeenCalled());
    expect(toastSpy.warning).toHaveBeenCalledWith(
      "The impediments saved in this browser couldn't be read, so they weren't moved; a copy is kept in this browser."
    );
    expect(toastSpy.success).not.toHaveBeenCalled();
  });
});

describe("LegacyToolMigrations: the old RACI store", () => {
  it("moves it into the workspace, backs it up and says so", async () => {
    window.localStorage.setItem(
      RACI_LEGACY_KEY,
      legacy({ "default:act-1": { "default:role-2": "R" } })
    );
    render(<LegacyToolMigrations />);
    await waitFor(() =>
      expect(stored()?.cells).toEqual({ "default:act-1": { "default:role-2": ["R"] } })
    );
    expect(window.localStorage.getItem(RACI_LEGACY_KEY)).toBe(null);
    expect(window.localStorage.getItem(`${RACI_LEGACY_KEY}:migrated`)).not.toBe(null);
    expect(toastSpy.success).toHaveBeenCalledWith(
      "Moved the RACI matrix saved in this browser into your workspace."
    );
  });

  it("never writes over a workspace matrix, and says the old one is kept", async () => {
    const existing: RaciMatrix = {
      id: RACI_ID,
      roles: [{ id: "r1", name: "Ana" }],
      activities: [{ id: "a1", name: "Release" }],
      cells: { a1: { r1: ["A"] } },
    };
    useWorkspaceStore.setState({ raciMatrices: [existing] });
    window.localStorage.setItem(
      RACI_LEGACY_KEY,
      legacy({ "default:act-0": { "default:role-0": "A" } })
    );
    render(<LegacyToolMigrations />);
    await waitFor(() => expect(window.localStorage.getItem(RACI_LEGACY_KEY)).toBe(null));
    expect(stored()).toEqual(existing);
    expect(toastSpy.success).not.toHaveBeenCalled();
    // Audit V3 DATA-10: the old matrix used to stay behind without a word.
    expect(toastSpy.warning).toHaveBeenCalledWith(
      "The RACI matrix saved in this browser wasn't moved: your workspace already has one. A copy is kept in this browser."
    );
  });

  it("waits until it is safe to write", async () => {
    migrationMode.value = "wait";
    window.localStorage.setItem(
      RACI_LEGACY_KEY,
      legacy({ "default:act-0": { "default:role-0": "A" } })
    );
    render(<LegacyToolMigrations />);
    await new Promise((r) => setTimeout(r, 20));
    expect(stored()).toBeUndefined();
    expect(window.localStorage.getItem(RACI_LEGACY_KEY)).not.toBe(null);
  });
});

describe("LegacyToolMigrations: what the app shell loads", () => {
  const src = (...parts: string[]) => readFileSync(join(process.cwd(), "src", ...parts), "utf8");
  /** The module specifiers a file imports statically (an import may span lines). */
  const staticImports = (code: string) => {
    const re = /^import[^;]*?from\s+"([^"]+)";/gm;
    const found: string[] = [];
    for (let m = re.exec(code); m; m = re.exec(code)) found.push(m[1]);
    return found;
  };

  it("checks for the old RACI store without loading the RACI model", () => {
    const mount = src("components", "data", "legacy-tool-migrations.tsx");
    const imports = staticImports(mount);
    expect(imports).toContain("@/lib/raci/legacy-key");
    expect(imports.filter((s) => s.includes("raci") && s !== "@/lib/raci/legacy-key")).toEqual([]);
    // The move, with the model, loads only when it runs.
    expect(mount).toContain('await import("@/app/(tools)/raci/migrate")');
    // The check's module imports nothing.
    expect(staticImports(src("lib", "raci", "legacy-key.ts"))).toEqual([]);
  });

  it("keeps the model's names for the key and the check", () => {
    expect(model.RACI_LEGACY_KEY).toBe(legacyKey.RACI_LEGACY_KEY);
    expect(model.RACI_LEGACY_KEY).toBe("agile-toolkit:raci");
    expect(model.hasLegacyRaci).toBe(legacyKey.hasLegacyRaci);
  });

  it("tells when the old store is there, and never throws", () => {
    const { hasLegacyRaci } = legacyKey;
    expect(hasLegacyRaci({ getItem: () => null })).toBe(false);
    expect(hasLegacyRaci({ getItem: (k) => (k === "agile-toolkit:raci" ? "{}" : null) })).toBe(
      true
    );
    expect(hasLegacyRaci(null)).toBe(false);
    expect(
      hasLegacyRaci({
        getItem: () => {
          throw new Error("blocked");
        },
      })
    ).toBe(false);
    window.localStorage.setItem(RACI_LEGACY_KEY, "{}");
    expect(hasLegacyRaci()).toBe(true);
  });
});
