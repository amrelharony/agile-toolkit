import { describe, expect, it } from "vitest";
import { HOLIDAY_IDS, loadTheme } from "@/lib/holiday/themes";

/** What a mode (a click's push, the pointer's trail) adds to the page. */
interface Adds {
  quantity: number;
  particles?: { life?: { count?: number; duration?: { value?: number } } };
}

describe("the particles a visitor adds by clicking and pointing", () => {
  it.each(HOLIDAY_IDS)("are gone again within seconds on %s", async (id) => {
    const theme = await loadTheme(id);
    const modes = (theme.particleConfig?.interactivity?.modes ?? {}) as Record<string, Adds>;
    const adding = [modes.push, modes.trail].filter(Boolean);
    expect(adding.length).toBeGreaterThan(0);
    for (const mode of adding) {
      expect(mode.particles?.life?.count).toBe(1);
      const seconds = mode.particles?.life?.duration?.value;
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(3);
    }
  });
});
