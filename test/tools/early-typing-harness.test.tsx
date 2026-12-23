/**
 * The early-typing census's own rules (early-typing-harness.tsx): what
 * counts as a field that takes typing, and which pages the whole-app census
 * reads.
 */
import { describe, expect, it } from "vitest";
import { appPages, enabledFields } from "./early-typing-harness";

describe("the early-typing census", () => {
  it("counts a field in a disabled fieldset's first legend as taking typing, as a browser does", () => {
    const host = document.createElement("div");
    host.innerHTML = `
      <fieldset disabled>
        <legend><input aria-label="In the legend" /></legend>
        <input aria-label="In the body" />
        <select aria-label="Also in the body"><option>One</option></select>
      </fieldset>`;
    expect(enabledFields(host)).toEqual(["input In the legend"]);
  });

  it("reads every page under src/app, the home page, nested and dynamic routes included", () => {
    const pages = appPages();
    expect(pages.length).toBeGreaterThan(190);
    expect(pages).toEqual(
      expect.arrayContaining([
        ".",
        "(tools)/retro",
        "(tools)/icebreaker/play",
        "(tools)/comics/ep/[n]",
        "(meta)/history",
        "(guest)/guest/join",
        "(guest)/guest/[tool]/[entityId]",
        "join/[tool]/[code]",
        "settings/squads",
      ])
    );
  });
});
