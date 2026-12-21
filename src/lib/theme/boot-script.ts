/**
 * Theme constants shared by the server layout and the client theme module.
 * Kept free of "use client" so app/layout.tsx can inline the boot script.
 */

/** "hc" is a local high contrast preference and takes precedence. */
export type ThemePreference = "system" | "dark" | "light" | "hc";
export type AppliedTheme = "dark" | "light" | "hc";

export const THEME_STORAGE_KEY = "ae-theme";
/** Theme for visitors who haven't chosen one: follow the system. */
export const DEFAULT_PREFERENCE: ThemePreference = "system";

/** Browser chrome colour per applied theme (matches --bg). */
export const THEME_COLORS: Record<AppliedTheme, string> = {
  dark: "#102329",
  light: "#faf9f5",
  hc: "#000000",
};

/**
 * Blocking script for <head>: apply the stored (or system) theme and the
 * matching theme-color before first paint, so there's no wrong-theme flash.
 */
export const THEME_BOOT_SCRIPT = `(function(){
  var p;
  try{p=localStorage.getItem("${THEME_STORAGE_KEY}")}catch(e){}
  try{var shared=document.cookie.match(/(?:^|;\\s*)amr_theme=(dark|light|auto)(?:;|$)/);if(shared&&p!=="hc")p=shared[1]}catch(e){}
  var t=p==="dark"||p==="light"||p==="hc"?p:window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
  var r=document.documentElement;
  r.classList.remove("dark","light","hc");
  r.classList.add(t);
  r.setAttribute("data-theme",t);
  r.setAttribute("data-amr-theme",t==="light"?"light":"dark");
  var c={dark:"${THEME_COLORS.dark}",light:"${THEME_COLORS.light}",hc:"${THEME_COLORS.hc}"}[t];
  document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute("content",c)})
})()`;
