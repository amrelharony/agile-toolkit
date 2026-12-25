import { beforeEach, describe, expect, it } from "vitest";
import { useMascotStore } from "@/lib/agent/mascot/store";

/**
 * What is saved of Amr's look: whether he may feel the phone move. An aura
 * colour could be saved beside it once, set by a command of the AI chat. The
 * chat is gone, so a colour left in a browser is not read: nothing on the site
 * could take it off again.
 */

const KEY = "mascot_appearance";
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
const mascot = () => useMascotStore.getState();

beforeEach(() => {
  localStorage.clear();
  mascot().reset();
});

describe("Amr's saved look", () => {
  it("leaves out a colour the chat saved, and keeps the choice about the phone", () => {
    localStorage.setItem(KEY, JSON.stringify({ auraColor: "#ff0000", feelPhone: false }));
    mascot().hydrateAppearance();
    expect(mascot().auraColor).toBeNull();
    expect(mascot().feelPhone).toBe(false);
  });

  it("never saves a colour: the Konami sweep's goes with the page", () => {
    mascot().setAuraColor("var(--danger)");
    expect(mascot().auraColor).toBe("var(--danger)");
    expect(saved()).toBeNull();
    mascot().setFeelPhone(true);
    expect(saved()).toEqual({ feelPhone: true });
  });

  it("starts with no choice when what is saved can't be read", () => {
    localStorage.setItem(KEY, "{broken");
    mascot().hydrateAppearance();
    expect(mascot().feelPhone).toBeNull();
    mascot().setFeelPhone(true);
    expect(saved()).toEqual({ feelPhone: true });
  });
});
