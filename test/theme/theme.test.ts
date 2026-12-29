import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { ThemeRestore } from "@/components/layout/theme-restore";
import {
  applyStoredTheme,
  applyTheme,
  getThemePreference,
  resolveTheme,
  setThemePreference,
  THEME_BOOT_SCRIPT,
  THEME_COLORS,
} from "@/lib/theme/theme";

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = "amr_theme=; Max-Age=0; Path=/";
  delete document.documentElement.dataset.amrTheme;
  localStorage.clear();
  document.documentElement.className = "";
  document.documentElement.removeAttribute("data-theme");
});

/** <html> as layout.tsx writes it, before any script has run. */
function asTheServerWroteIt() {
  document.documentElement.className = "light";
  document.documentElement.removeAttribute("data-theme");
}

describe("theme", () => {
  it("resolves 'system' to the OS theme", () => {
    expect(resolveTheme("system", "light")).toBe("light");
    expect(resolveTheme("hc", "light")).toBe("hc");
  });

  it("stores the preference and applies it to <html>", () => {
    setThemePreference("light");
    expect(getThemePreference()).toBe("light");
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("keeps exactly one theme class", () => {
    applyTheme("dark");
    applyTheme("hc");
    const cls = document.documentElement.classList;
    expect([cls.contains("dark"), cls.contains("light"), cls.contains("hc")]).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("boot script applies a stored theme before React runs", () => {
    localStorage.setItem("ae-theme", "hc");
    // eslint-disable-next-line no-new-func
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.classList.contains("hc")).toBe(true);
  });

  it("boot script follows the OS when 'system' is chosen", () => {
    localStorage.setItem("ae-theme", "system");
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("light"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    // eslint-disable-next-line no-new-func
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    vi.unstubAllGlobals();
  });

  it("follows system colour by default", () => {
    // eslint-disable-next-line no-new-func
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(getThemePreference()).toBe("system");
  });

  it("keeps a stored choice for visitors who already made one", () => {
    localStorage.setItem("ae-theme", "dark");
    // eslint-disable-next-line no-new-func
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(getThemePreference()).toBe("dark");
  });

  it("boot script follows a dark OS by default and when 'system' is chosen", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("dark"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    // eslint-disable-next-line no-new-func
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    localStorage.setItem("ae-theme", "system");
    // eslint-disable-next-line no-new-func
    new Function(THEME_BOOT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    vi.unstubAllGlobals();
  });

  it("applies the stored choice again where the boot script never ran", () => {
    localStorage.setItem("ae-theme", "hc");
    asTheServerWroteIt();
    applyStoredTheme();
    expect(document.documentElement.getAttribute("data-theme")).toBe("hc");
    expect(document.documentElement.classList.contains("light")).toBe(false);
  });

  it("puts a night visitor's theme back on a page the server couldn't render", () => {
    localStorage.setItem("ae-theme", "dark");
    asTheServerWroteIt();
    render(createElement(ThemeRestore));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("prints in the light colours, then puts the screen's theme back", () => {
    localStorage.setItem("ae-theme", "hc");
    const { unmount } = render(createElement(ThemeRestore));
    const root = document.documentElement;
    window.dispatchEvent(new Event("beforeprint"));
    expect(root.classList.contains("light")).toBe(true);
    expect(root.classList.contains("hc")).toBe(false);
    window.dispatchEvent(new Event("afterprint"));
    expect(root.classList.contains("light")).toBe(false);
    expect(root.classList.contains("hc")).toBe(true);
    unmount();
    window.dispatchEvent(new Event("beforeprint"));
    expect(root.classList.contains("hc")).toBe(true);
  });

  it("uses the shared choice before first paint but preserves high contrast", () => {
    document.cookie = "amr_theme=dark; Path=/";
    localStorage.setItem("ae-theme", "light");
    // eslint-disable-next-line no-new-func
    const boot = new Function(THEME_BOOT_SCRIPT);
    boot();
    expect(getThemePreference()).toBe("dark");
    expect(document.documentElement.dataset.amrTheme).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    localStorage.setItem("ae-theme", "hc");
    boot();
    expect(getThemePreference()).toBe("hc");
    expect(document.documentElement.dataset.theme).toBe("hc");
  });

  it("keeps the navigation and toolkit in sync after a theme event", () => {
    render(createElement(ThemeRestore));
    window.dispatchEvent(new CustomEvent("amr:theme", { detail: { theme: "dark" } }));
    expect(getThemePreference()).toBe("dark");
    expect(document.documentElement.dataset.amrTheme).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("honours shared auto over a stale fixed theme on boot and on return", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("light"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    localStorage.setItem("ae-theme", "dark");
    document.cookie = "amr_theme=auto; Path=/";
    // eslint-disable-next-line no-new-func
    new Function(THEME_BOOT_SCRIPT)();
    expect(getThemePreference()).toBe("system");
    expect(document.documentElement.dataset.theme).toBe("light");
    render(createElement(ThemeRestore));
    applyTheme("dark");
    window.dispatchEvent(new CustomEvent("amr:theme", { detail: { theme: "auto", shared: true } }));
    expect(localStorage.getItem("ae-theme")).toBe("system");
    expect(document.documentElement.dataset.theme).toBe("light");
    localStorage.setItem("ae-theme", "hc");
    expect(getThemePreference()).toBe("hc");
  });

  it("does not reset high contrast after a change on another site", () => {
    localStorage.setItem("ae-theme", "hc");
    render(createElement(ThemeRestore));
    window.dispatchEvent(new CustomEvent("amr:theme", { detail: { theme: "light" } }));
    expect(getThemePreference()).toBe("hc");
    expect(document.documentElement.dataset.theme).toBe("hc");
  });

  it("uses light when no dark preference is available", () => {
    asTheServerWroteIt();
    render(createElement(ThemeRestore));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(document.documentElement.className).toBe("light");
  });

  it("gives the browser chrome the same colour as each theme's paper", () => {
    const css = readFileSync(path.resolve(__dirname, "../../src/app/globals.css"), "utf8");
    const paper = (selector: string) => {
      const start = css.indexOf(selector);
      return css.slice(start).match(/--bg:\s*(#[0-9a-f]{6});/i)?.[1];
    };
    expect(THEME_COLORS.dark).toBe(paper(":root {"));
    expect(THEME_COLORS.light).toBe(paper('[data-theme="light"] {'));
    expect(THEME_COLORS.hc).toBe(paper('[data-theme="hc"] {'));
  });
});
