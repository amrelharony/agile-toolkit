"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_PREFERENCE,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  type AppliedTheme,
  type ThemePreference,
} from "./boot-script";

export {
  DEFAULT_PREFERENCE,
  THEME_BOOT_SCRIPT,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  type AppliedTheme,
  type ThemePreference,
} from "./boot-script";

declare global {
  interface Window {
    AmrNetwork?: { remember: (mode: "light" | "dark" | "auto") => void; refresh: () => void };
  }
}

const listeners = new Set<() => void>();

// Read only the colour preference shared on Amr's sites. Access to either
// store may be blocked independently. High contrast is local to the toolkit.
function readPreference(): ThemePreference {
  let local: string | null = null;
  try {
    local = window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
  if (local === "hc") return local;
  try {
    const shared = document.cookie.match(/(?:^|;\s*)amr_theme=(dark|light|auto)(?:;|$)/)?.[1];
    if (shared === "auto") return "system";
    if (shared === "dark" || shared === "light") return shared;
  } catch {
    /* cookies blocked */
  }
  return local === "dark" || local === "light" ? local : DEFAULT_PREFERENCE;
}

let read: ThemePreference | null = null;
/** readPreference, once for everything drawn in one go: each note on a board asks. */
function snapshotPreference(): ThemePreference {
  if (read === null) {
    read = readPreference();
    queueMicrotask(() => {
      read = null;
    });
  }
  return read;
}

function systemTheme(): AppliedTheme {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function resolveTheme(pref: ThemePreference, system: AppliedTheme): AppliedTheme {
  return pref === "system" ? system : pref;
}

/** Put the classes, data attribute and meta theme-color on <html>. */
export function applyTheme(theme: AppliedTheme): void {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
  root.classList.toggle("hc", theme === "hc");
  root.setAttribute("data-theme", theme);
  root.dataset.amrTheme = theme === "light" ? "light" : "dark";
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", THEME_COLORS[theme]));
}

/**
 * Apply the stored choice again. When the server can't render a page, Next
 * sends a bare document and the browser builds the whole app itself: the boot
 * script is in <head> but never runs, so <html> keeps layout.tsx's own classes.
 */
export function applyStoredTheme(): void {
  applyTheme(resolveTheme(readPreference(), systemTheme()));
}

/**
 * A printed page is drawn in the light colours whatever the screen shows: the
 * other themes' pale words and lines are lost on white paper (globals.css, ON PAPER).
 */
export function printInLight(): () => void {
  const light = () => applyTheme("light");
  window.addEventListener("beforeprint", light);
  window.addEventListener("afterprint", applyStoredTheme);
  return () => {
    window.removeEventListener("beforeprint", light);
    window.removeEventListener("afterprint", applyStoredTheme);
  };
}

export function getThemePreference(): ThemePreference {
  if (typeof window === "undefined") return DEFAULT_PREFERENCE;
  return readPreference();
}

export function setThemePreference(pref: ThemePreference, share = true): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    /* preference stays for this page only */
  }
  read = null;
  if (share && pref !== "hc") window.AmrNetwork?.remember(pref === "system" ? "auto" : pref);
  applyTheme(resolveTheme(pref, systemTheme()));
  listeners.forEach((l) => l());
}

let systemWatchInstalled = false;
function ensureSystemWatch() {
  if (systemWatchInstalled || typeof window === "undefined") return;
  systemWatchInstalled = true;
  try {
    window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
      if (readPreference() === "system") applyTheme(systemTheme());
      listeners.forEach((l) => l());
    });
  } catch {
    /* old browser: no live updates */
  }
}

function subscribe(listener: () => void) {
  ensureSystemWatch();
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY) return;
    applyTheme(resolveTheme(readPreference(), systemTheme()));
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The visitor's preference (the default on the server). */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, snapshotPreference, () => DEFAULT_PREFERENCE);
}

/** The theme in effect (light on the server). */
export function useAppliedTheme(): AppliedTheme {
  return useSyncExternalStore(
    subscribe,
    () => resolveTheme(snapshotPreference(), systemTheme()),
    () => "light"
  );
}
