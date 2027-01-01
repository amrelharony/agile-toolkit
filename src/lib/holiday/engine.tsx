"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import { useSearchParams } from "next/navigation";
import { X, Sparkles } from "lucide-react";
import { useHolidayStore } from "@/lib/stores/holiday-store";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { getActiveHolidayIds, windowKey } from "./detect";
import { todayInCairo } from "./calendars/gregorian";
import { loadTheme, HOLIDAY_IDS } from "./themes";
import type { HolidayId, HolidayTheme, HolidayWindow } from "./types";
import type { ISourceOptions } from "@tsparticles/engine";
import { isSaveData } from "./save-data";
import { cn } from "@/lib/utils";
import { useMoodProfile } from "@/lib/emotion/use-mood";
import { useWeather } from "@/lib/weather/provider";
import { loadGsap } from "@/lib/emotion/gsap";

// tsparticles is dynamic-imported so its bundles stay out of the critical
// path.  We cache the init promise so concurrent calls dedupe, and only
// commit the success flag after the engine actually initialises — that way
// a transient network failure doesn't lock out future retries.
//
// IMPORTANT: loadSlim alone does NOT cover everything our themes declare.
// `move.trail`, `wobble`, `twinkle`, `emitters`, `move.path` and the
// `trail` interaction mode each ship as separate packages and silently
// no-op when not registered — that's how the previous "audit-clean"
// version had unrendered fireworks (eid-fitr emitters) and missing wobble
// across most themes. We load each one explicitly so what the theme
// declares is what the user actually sees.
let particlesInitPromise: Promise<boolean> | null = null;

async function initParticles(): Promise<boolean> {
  if (particlesInitPromise) return particlesInitPromise;
  particlesInitPromise = (async () => {
    try {
      const { initParticlesEngine } = await import("@tsparticles/react");
      const { loadSlim } = await import("@tsparticles/slim");
      const { loadEmittersPlugin } = await import("@tsparticles/plugin-emitters");
      const { loadWobbleUpdater } = await import("@tsparticles/updater-wobble");
      const { loadTwinkleUpdater } = await import("@tsparticles/updater-twinkle");
      const { loadTrailEffect } = await import("@tsparticles/effect-trail");
      const { loadExternalTrailInteraction } =
        await import("@tsparticles/interaction-external-trail");
      const { loadPolygonPath } = await import("@tsparticles/path-polygon");
      await initParticlesEngine(async (engine) => {
        await loadSlim(engine);
        await loadEmittersPlugin(engine);
        await loadWobbleUpdater(engine);
        await loadTwinkleUpdater(engine);
        await loadTrailEffect(engine);
        await loadExternalTrailInteraction(engine);
        await loadPolygonPath(engine);
      });
      return true;
    } catch {
      // Reset so a future theme activation can retry
      particlesInitPromise = null;
      return false;
    }
  })();
  return particlesInitPromise;
}

const Particles = dynamic(
  part(() => import("@tsparticles/react").then((m) => m.default)),
  {
    ssr: false,
    loading: () => null,
  }
);

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function injectThemeStyle(id: string, cssTokens: Record<string, string>) {
  if (typeof document === "undefined") return;
  const styleId = "holiday-theme-tokens";
  let el = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = styleId;
    document.head.appendChild(el);
  }
  // Theme modules are bundled code so values are trusted, but a stray "}" or
  // angle-bracket in a token value would break out of the :root rule and
  // potentially the <style> element. Strip selector-breaking chars defensively.
  const sanitize = (v: string) => String(v).replace(/[}<>]/g, "");
  const body = Object.entries(cssTokens)
    .map(([k, v]) => `${k}: ${sanitize(v)};`)
    .join("\n");
  el.textContent = `:root{\n${body}\n}\n[data-holiday-theme="${id}"]{\n${body}\n}`;
  document.documentElement.setAttribute("data-holiday-theme", id);
}

function removeThemeStyle() {
  if (typeof document === "undefined") return;
  const el = document.getElementById("holiday-theme-tokens");
  if (el) el.remove();
  document.documentElement.removeAttribute("data-holiday-theme");
}

interface ResolvedTheme extends HolidayTheme {
  window: HolidayWindow;
}

/** How long the artwork greets before it fades, and how long the fade takes. */
const GREETING_MS = 7000;
const FADE_MS = 1000;

export function HolidayEngine() {
  const searchParams = useSearchParams();
  const requested = searchParams?.get("previewHoliday") as HolidayId | null;
  const previewParam = requested && HOLIDAY_IDS.includes(requested) ? requested : null;

  const [hydrated, setHydrated] = useState(false);
  const [theme, setTheme] = useState<ResolvedTheme | null>(null);
  const [particlesReady, setParticlesReady] = useState(false);

  const enabled = useHolidayStore((s) => s.enabled);
  const dismissedWindows = useHolidayStore((s) => s.dismissedWindows);
  const previewThemeId = useHolidayStore((s) => s.previewThemeId);
  const dismiss = useHolidayStore((s) => s.dismiss);
  // Keep the dismiss action out of the tab order while Amr's panel is open.
  const amrPanelOpen = useMascotStore((s) => s.panel !== null);

  // Rehydrate the store, then mark hydrated. rehydrate() can return a Promise
  // on async storages — set hydrated only after it resolves so the first
  // render doesn't read default `enabled`/`dismissedWindows` and briefly flash
  // a holiday theme that the user already dismissed.
  useEffect(() => {
    let cancelled = false;
    // R10: catch the rehydrate failure path. Corrupt persisted state
    // previously left `hydrated` false forever — the holiday detection
    // effect bailed and no theme ever loaded. Better to boot with
    // defaults than block forever.
    void Promise.resolve(useHolidayStore.persist.rehydrate())
      .then(() => {
        if (!cancelled) setHydrated(true);
      })
      .catch((err) => {
        if (process.env.NODE_ENV !== "production") {
          // eslint-disable-next-line no-console
          console.warn("[holiday] rehydrate failed:", err);
        }
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Detect active holiday + load its module
  useEffect(() => {
    if (!hydrated) return;
    if (!enabled && !previewParam && !previewThemeId) {
      setTheme(null);
      removeThemeStyle();
      return;
    }

    let cancelled = false;
    // Key of the theme currently applied by THIS effect run. The periodic
    // re-checks below re-run loadActive; without this guard every re-check
    // would setTheme(new object) for the same holiday, restarting the
    // particles + GSAP overlay timelines for no visual reason.
    let appliedKey: string | null = null;
    let revision = 0;

    const loadActive = async () => {
      const requestedAt = ++revision;
      const themeFor = async (id: HolidayId) => {
        // An optional chunk can be cancelled during navigation or missing
        // offline. Don't leave the old celebration on the next day, and
        // allow a fresh attempt when the connection returns.
        const mod = await loadTheme(id).catch(() => null);
        if (cancelled || requestedAt !== revision) return null;
        if (!mod) {
          appliedKey = null;
          setTheme(null);
          removeThemeStyle();
        }
        return mod;
      };
      // Preview overrides — dev param, then store-level preview
      const forcedId = previewParam ?? previewThemeId;
      if (forcedId && HOLIDAY_IDS.includes(forcedId)) {
        if (appliedKey === `preview:${forcedId}`) return;
        const mod = await themeFor(forcedId);
        if (!mod || cancelled || requestedAt !== revision) return;
        appliedKey = `preview:${forcedId}`;
        // Use a synthetic window so dismissal is distinct from real windows.
        // Anchor the synthetic date to Cairo so preview dismissal keys line up
        // with real-window dismissal keys (which are Cairo-anchored).
        const now = todayInCairo(new Date()).iso;
        setTheme({ ...mod, window: { startISO: now, endISO: now } });
        injectThemeStyle(forcedId, mod.cssTokens);
        return;
      }

      if (!enabled) return;
      const detection = getActiveHolidayIds();
      if (!detection.active) {
        appliedKey = null;
        setTheme(null);
        removeThemeStyle();
        return;
      }
      const key = windowKey(detection.active.id, detection.active.window);
      if (dismissedWindows[key]) {
        appliedKey = null;
        setTheme(null);
        removeThemeStyle();
        return;
      }
      if (appliedKey === key) return;
      const mod = await themeFor(detection.active.id);
      if (!mod || cancelled || requestedAt !== revision) return;
      appliedKey = key;
      setTheme({ ...mod, window: detection.active.window });
      injectThemeStyle(detection.active.id, mod.cssTokens);
    };

    void loadActive();

    // R11: nothing re-evaluated the Cairo-day holiday windows on a
    // long-lived tab — a theme neither appeared at its window start nor
    // disappeared past endISO until a reload or a pref change. Re-check
    // on a slow cadence and when the tab returns to the foreground; the
    // appliedKey guard above makes repeat checks no-ops.
    const recheckId = window.setInterval(
      () => {
        void loadActive();
      },
      60 * 60 * 1000
    );
    const onVisibility = () => {
      if (document.visibilityState === "visible") void loadActive();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(recheckId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onVisibility);
      // R9: full unmount (SPA navigation away from where HolidayEngine
      // mounts) previously left the `<style id="holiday-theme-tokens">`
      // element on `:root`, persistently overriding the global theme.
      // Strip it on every cleanup — if the next effect run picks a
      // theme, it re-injects via `injectThemeStyle`, so this is safe.
      removeThemeStyle();
    };
  }, [hydrated, enabled, dismissedWindows, previewThemeId, previewParam]);

  // Init tsparticles once when a theme is active — only marks ready when
  // initialisation actually succeeded.
  useEffect(() => {
    if (!theme) return;
    if (prefersReducedMotion()) return;
    if (isSaveData()) return;
    let alive = true;
    void initParticles().then((ok) => {
      if (alive && ok) setParticlesReady(true);
    });
    return () => {
      alive = false;
    };
  }, [theme]);

  // Cross-integration: the emotion engine's mood profile and the Cairo weather
  // wind speed both modulate the particle drift velocity. Playful moods speed
  // particles up, Melancholy slows them; a breezy day in Cairo pushes drift
  // outward.  This is the "wind speed → particle drift" integration the spec
  // asks for, combined with the emotion-driven tempo.
  const moodProfile = useMoodProfile();
  const { weather } = useWeather();
  // Depend on the full weather object; windSpeed is the only property we read
  // but the object identity is the stable signal from the provider.
  const windMultiplier = useMemo(() => {
    if (!weather) return 1;
    // Defensive: a stub weather provider or a partial API response could send
    // NaN/undefined and silently zero out particle drift. Fall back to 1 in
    // those cases so the holiday theme still animates.
    const ws =
      typeof weather.windSpeed === "number" && Number.isFinite(weather.windSpeed)
        ? weather.windSpeed
        : 3;
    // 3 m/s ≈ normal, 6 m/s → 2x, cap at 3x so gusts don't launch particles off-screen
    return Math.min(3, Math.max(0.5, ws / 3));
  }, [weather]);

  const particleOptions = useMemo<ISourceOptions | null>(() => {
    if (!theme?.particleConfig) return null;
    const base = theme.particleConfig;
    const baseMove = base.particles?.move;
    const baseSpeed =
      typeof baseMove === "object" &&
      baseMove &&
      "speed" in baseMove &&
      typeof baseMove.speed === "number"
        ? baseMove.speed
        : 1;
    const scaledSpeed = baseSpeed * moodProfile.particleSpeed * windMultiplier;
    // Force window-level event detection so the underlying UI keeps its
    // pointer-events while interactive themes (click bursts, hover-attract)
    // still receive mouse signals. Themes can set their own interactivity.modes
    // without worrying about this plumbing.
    return {
      ...base,
      detectRetina: base.detectRetina ?? true,
      interactivity: {
        ...(base.interactivity ?? {}),
        detectsOn: "window",
        events: {
          ...(base.interactivity?.events ?? {}),
          resize: { enable: true, delay: 0.5 },
        },
      },
      particles: {
        ...base.particles,
        move: {
          ...(typeof baseMove === "object" ? baseMove : {}),
          speed: scaledSpeed,
        },
      },
    } as ISourceOptions;
  }, [theme, moodProfile.particleSpeed, windMultiplier]);

  // One element per set of options. Particles starts over whenever it renders
  // again, so a new one on every render had all the dots jump each time Amr's
  // panel opened or closed, and each minute as the weather badge ticks.
  const particles = useMemo(
    () =>
      theme && particleOptions ? (
        <Particles
          id={`holiday-particles-${theme.id}`}
          options={particleOptions}
          className="h-full w-full"
        />
      ) : null,
    [theme, particleOptions]
  );

  // The artwork fades out in its own space. The label, colours and dots
  // stay until dismissal. A preview keeps the artwork up too.
  const isPreview = !!previewParam || !!previewThemeId;
  const [artwork, setArtwork] = useState<"up" | "fading" | "gone">("up");
  useEffect(() => {
    setArtwork("up");
    if (!theme?.overlay || isPreview) return;
    const fade = window.setTimeout(() => setArtwork("fading"), GREETING_MS);
    const go = window.setTimeout(() => setArtwork("gone"), GREETING_MS + FADE_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(go);
    };
  }, [theme, isPreview]);
  const artworkGone = artwork === "gone";

  // ------------------------------------------------------------------------
  // SVG overlay + GSAP animation
  // ------------------------------------------------------------------------
  // After the overlay SVG mounts, lazy-load GSAP and run the theme's `animate`
  // hook. The hook returns a cleanup (to kill its timeline) which we invoke on
  // theme unmount. Reduced-motion users skip the animate hook entirely; the
  // static SVG still renders so the theme isn't visually empty.
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const overlayCleanupRef = useRef<(() => void) | null>(null);
  // Stash the latest windMultiplier in a ref so themes that care can read the
  // current value at any time without forcing the effect (and its GSAP
  // timeline) to tear down + rebuild on every weather refresh — which would
  // visibly restart e.g. the Halloween bat flight loop every ~hour.
  const windMultiplierRef = useRef(windMultiplier);
  useEffect(() => {
    windMultiplierRef.current = windMultiplier;
  }, [windMultiplier]);

  useEffect(() => {
    if (!theme?.overlay || artworkGone) return;
    if (prefersReducedMotion()) return;
    if (isSaveData()) return;

    const container = overlayRef.current;
    if (!container) return;
    const svg = container.querySelector("svg") as SVGSVGElement | null;
    if (!svg) return;

    let cancelled = false;
    void loadGsap()
      .then((mod) => {
        if (cancelled) return;
        try {
          const cleanup = theme.overlay?.animate?.(svg, {
            gsap: mod.default,
            reducedMotion: false,
            // Capture the wind value at mount; weather changes don't restart
            // the timeline. Themes that need live wind should read from a
            // global signal instead.
            windMultiplier: windMultiplierRef.current,
          });
          if (typeof cleanup === "function") {
            overlayCleanupRef.current = cleanup;
          }
        } catch (err) {
          if (process.env.NODE_ENV !== "production") {
            // eslint-disable-next-line no-console
            console.warn("[holiday] overlay animate failed:", err);
          }
        }
      })
      .catch(() => {
        // GSAP failed to load — overlay still renders statically. Skip silently.
      });

    return () => {
      cancelled = true;
      const cleanup = overlayCleanupRef.current;
      overlayCleanupRef.current = null;
      if (cleanup) {
        try {
          cleanup();
        } catch {
          /* ignore — cleanup best-effort */
        }
      }
    };
  }, [theme, artworkGone]);

  // One html object per theme. Next's React writes innerHTML again whenever
  // this object changes, without comparing the markup, so a new one on every
  // render threw away the nodes GSAP was moving and the artwork stood still.
  const overlayHtml = useMemo(() => ({ __html: theme?.overlay?.svg ?? "" }), [theme]);

  if (!theme) return null;

  const showParticles = particles && particlesReady && !prefersReducedMotion() && !isSaveData();

  const dismissKey = windowKey(theme.id, theme.window);

  function closeTheme() {
    if (!isPreview) {
      dismiss(dismissKey);
      return;
    }
    if (previewParam) {
      // The query takes precedence over the store. Clearing just the store
      // would leave a linked preview on the page and bring it back on reload.
      const url = new URL(window.location.href);
      url.searchParams.delete("previewHoliday");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    useHolidayStore.getState().setPreview(null);
  }

  return (
    <>
      {showParticles ? (
        <div
          className="pointer-events-none fixed inset-0 z-[5]"
          aria-hidden="true"
          data-holiday-canvas={theme.id}
        >
          {particles}
        </div>
      ) : null}

      {/* Share the site bar's visibility rules, including presentation and
          full-screen boards. The artwork stays in flow, clear of tool controls.
          Keep the row at the same height when the greeting fades. */}
      <div
        data-chrome="network"
        data-holiday-greeting={theme.id}
        className="border-b border-border bg-bg2 text-text"
      >
        <div className="mx-auto flex min-h-12 max-w-[1248px] items-center justify-between gap-2 px-3 sm:px-6">
          <span className="flex min-w-0 items-center gap-2 text-xs font-medium sm:text-sm">
            <Sparkles aria-hidden="true" className="size-4 shrink-0 text-accent" />
            <span className="break-words">{theme.name}</span>
          </span>
          {theme.overlay && !artworkGone ? (
            <div
              ref={overlayRef}
              className={cn(
                "pointer-events-none h-10 w-24 min-w-0 shrink overflow-hidden rounded-md bg-[#102f35] transition-opacity duration-1000 motion-reduce:transition-none sm:w-32 [&>svg]:h-full [&>svg]:w-full",
                artwork === "fading" && "opacity-0",
                theme.overlay.className
              )}
              aria-hidden="true"
              data-holiday-overlay={theme.id}
              // Only bundled theme assets are rendered here.
              dangerouslySetInnerHTML={overlayHtml}
            />
          ) : null}
          <button
            type="button"
            onClick={closeTheme}
            className={cn(
              "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium text-sub hover:bg-accent/5 hover:text-text active-press",
              amrPanelOpen && "invisible"
            )}
            disabled={amrPanelOpen}
            aria-hidden={amrPanelOpen || undefined}
            aria-label={`Dismiss ${theme.name} theme`}
            data-no-sound="true"
          >
            <span className="hidden sm:inline">Dismiss</span>
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </>
  );
}
