import { beforeEach, describe, expect, it } from "vitest";
import { useMascotStore } from "@/lib/agent/mascot/store";

/**
 * Amr's colour and whether he may feel the phone move are saved together.
 * With the site open in two tabs, a change to one in an older tab saved its
 * old copy of the other too: a colour picked there switched his sense of the
 * phone back on after the visitor had switched it off.
 */

const KEY = "mascot_appearance";
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
const mascot = () => useMascotStore.getState();
/** What another tab saves. */
const otherTab = (auraColor: string | null, feelPhone: boolean | null) =>
  localStorage.setItem(KEY, JSON.stringify({ auraColor, feelPhone }));

beforeEach(() => {
  localStorage.clear();
  mascot().reset();
});

describe("Amr's look settings in two tabs", () => {
  it("a colour picked in an older tab leaves the phone's motion off", () => {
    otherTab("#ff0000", true);
    mascot().hydrateAppearance();
    otherTab("#ff0000", false);
    mascot().setAuraColor("#00ff00");
    expect(saved()).toEqual({ auraColor: "#00ff00", feelPhone: false });
    // He stops here too, as the visitor asked.
    expect(mascot().feelPhone).toBe(false);
  });

  it("switching the motion in an older tab leaves the newer colour", () => {
    mascot().hydrateAppearance();
    otherTab("#ff0000", null);
    mascot().setFeelPhone(true);
    expect(saved()).toEqual({ auraColor: "#ff0000", feelPhone: true });
    expect(mascot().auraColor).toBe("#ff0000");
  });

  it("with nothing saved, or nothing readable, this tab's own choices stand", () => {
    mascot().setAuraColor("#00ff00");
    mascot().setFeelPhone(true);
    expect(saved()).toEqual({ auraColor: "#00ff00", feelPhone: true });
    localStorage.setItem(KEY, "{broken");
    mascot().setAuraColor(null);
    expect(saved()).toEqual({ auraColor: null, feelPhone: true });
  });
});
