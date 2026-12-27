"use client";

import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import type { ProviderId } from "@/lib/llm/types";
import {
  DEFAULT_OUTPUT_TOKENS,
  MAX_OUTPUT_TOKENS,
  MIN_OUTPUT_TOKENS,
  OLD_DEFAULT_OUTPUT_TOKENS,
} from "@/lib/llm/limits";

/**
 * BYOK LLM key storage.
 *
 * Deliberately NOT built on `createPersistedStore` — that helper exposes
 * `exportJSON` / `importJSON` actions, and we never want API keys to ride
 * along with a tool's data export. This store has no export action at all.
 *
 * The persistence storage is dual-routed:
 *   - storageMode = "session"  →  sessionStorage  (cleared on tab close)
 *   - storageMode = "device"   →  localStorage    (survives reload)
 *
 * Default is "session" — strongest privacy posture against XSS (which can
 * read both storages from this origin, but at least an attacker doesn't
 * inherit a long-lived key from a previous browsing session).
 *
 * Two tabs: those in "device" mode share one copy, so each takes what
 * another saves or removes there (otherTabs) and looks again before its own
 * change (catchUp): every change saves the whole store, and an older copy
 * would write a removed key back. A tab in "session" mode keeps its keys to
 * itself: it neither takes the device's copy nor writes over it.
 */

const STORE_KEY = "agile-toolkit:llm";

const otherTabs = otherTabsFollower(STORE_KEY);

interface ProviderConfigStored {
  apiKey: string;
  model: string;
}

interface LlmState {
  storageMode: "session" | "device";
  activeProvider: ProviderId | null;
  providers: Partial<Record<ProviderId, ProviderConfigStored>>;
  /** Max output tokens per call, thinking included. Keeps cost bounded even
   *  on accidental long-running requests. A saved limit stays, except the old
   *  default: that goes up when the model changes (see limitForNewModel). */
  maxOutputTokens: number;
  /** Set once the user typed a limit, so theirs is never taken for a default. */
  ownLimit?: boolean;
}

interface LlmActions {
  setStorageMode: (mode: "session" | "device") => void;
  setProvider: (id: ProviderId, apiKey: string, model: string) => void;
  removeProvider: (id: ProviderId) => void;
  setActiveProvider: (id: ProviderId | null) => void;
  setMaxOutputTokens: (n: number) => void;
  /** Wipes every provider key + active selection. Storage mode preference
   *  is preserved. */
  clearAll: () => void;
}

/** The highest the output limit goes. */
export const MAX_OUTPUT_TOKENS = 8192;

const initial: LlmState = {
  storageMode: "session",
  activeProvider: null,
  providers: {},
  maxOutputTokens: DEFAULT_OUTPUT_TOKENS,
};

/**
 * The output limit for a model that is new to this user. The old default was
 * enough for the models of its day; a current one can spend all of it on
 * thinking and answer nothing.
 */
function limitForNewModel({ maxOutputTokens, ownLimit }: LlmState): number {
  const isOldDefault = maxOutputTokens === OLD_DEFAULT_OUTPUT_TOKENS && !ownLimit;
  return isOldDefault ? DEFAULT_OUTPUT_TOKENS : maxOutputTokens;
}

/**
 * Storage adapter that switches between sessionStorage and localStorage
 * based on the CURRENT `storageMode` field of the state being written.
 *
 * Why on-demand routing? When the user toggles Session ↔ Device we want
 * the NEXT write to go to the new storage AND we want to migrate any
 * existing value across. The `setStorageMode` action handles the migration
 * explicitly; this adapter just makes sure the routine reads/writes use
 * the right storage in steady state.
 *
 * `getItem` peeks at both storages and returns whichever has a value —
 * sessionStorage first (it's the default, and a value here wins over a
 * stale localStorage copy from a previous device-mode session that the
 * user has since switched out of).
 */
function nullStorage(): StateStorage {
  return {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
}

const adaptiveStorage: StateStorage = {
  getItem: (name: string) => {
    if (typeof window === "undefined") return null;
    // BUG-W15: prefer the blob whose internal `storageMode` matches its
    // location. The previous "sessionStorage first" rule meant a stale
    // session-mode blob (e.g. leftover from a previous tab) would shadow
    // the newer localStorage value the user explicitly migrated to.
    const fromSession = (() => {
      try {
        return sessionStorage.getItem(name);
      } catch {
        return null;
      }
    })();
    const fromLocal = (() => {
      try {
        return localStorage.getItem(name);
      } catch {
        return null;
      }
    })();
    const modeOf = (raw: string | null): "session" | "device" | "unknown" => {
      if (!raw) return "unknown";
      try {
        const m = (JSON.parse(raw) as { state?: { storageMode?: string } })?.state?.storageMode;
        return m === "device" ? "device" : m === "session" ? "session" : "unknown";
      } catch {
        return "unknown";
      }
    };
    const sMode = modeOf(fromSession);
    const lMode = modeOf(fromLocal);
    // If session blob is genuinely session-mode, prefer it.
    if (fromSession && sMode === "session") return fromSession;
    // If local blob is genuinely device-mode, prefer it.
    if (fromLocal && lMode === "device") return fromLocal;
    // Mixed/unknown — fall back to first available.
    return fromSession ?? fromLocal;
  },
  setItem: (name: string, value: string) => {
    if (typeof window === "undefined") return;
    // Another tab's save, or its removal: there is nothing to save.
    if (otherTabs.applying) return;
    // Determine target storage from the value we're about to write.
    let mode: "session" | "device" = "session";
    try {
      const parsed = JSON.parse(value) as { state?: { storageMode?: string } };
      if (parsed?.state?.storageMode === "device") mode = "device";
    } catch {
      /* keep default */
    }
    try {
      if (mode === "session") {
        // What is on the device now is another tab's: this tab's own copy
        // left it when the person chose "session" (setStorageMode).
        sessionStorage.setItem(name, value);
        return;
      }
      localStorage.setItem(name, value);
      // Remove from the other storage so we don't keep a stale copy that
      // would resurrect on next rehydrate if the user clears the active one.
      sessionStorage.removeItem(name);
    } catch {
      /* quota / unavailable — silent best effort */
    }
    if (mode === "device") otherTabs.wrote(value);
  },
  removeItem: (name: string) => {
    if (typeof window === "undefined") return;
    sessionStorage.removeItem(name);
    localStorage.removeItem(name);
  },
};

/** What is saved on the device now, by any tab; null when nothing is, or it can't be read. */
function deviceCopy(): { state: LlmState } | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as {
      state?: Partial<LlmState>;
    } | null;
    const state = saved?.state;
    if (state?.storageMode !== "device" || !state.providers) return null;
    return saved as { state: LlmState };
  } catch {
    return null;
  }
}

/** `s` without provider `id`: the next one configured (in insertion order) is active, or none. */
function withoutProvider(
  s: Pick<LlmState, "providers" | "activeProvider">,
  id: ProviderId
): Pick<LlmState, "providers" | "activeProvider"> {
  const providers = { ...s.providers };
  delete providers[id];
  return {
    providers,
    activeProvider:
      s.activeProvider === id
        ? ((Object.keys(providers)[0] as ProviderId | undefined) ?? null)
        : s.activeProvider,
  };
}

/**
 * Before a change here: take what another tab saved or removed on the device
 * since this one looked. The `storage` event has usually brought it already,
 * but a tab asleep in the background can miss one. A tab whose own last save
 * failed keeps what it holds, which is nowhere else.
 */
function catchUp(): void {
  if (useLlmStore.getState().storageMode !== "device" || !otherTabs.inStep) return;
  if (otherTabs.stored()) otherTabs.readAgain();
  else useLlmStore.setState({ providers: {}, activeProvider: null });
}

export const useLlmStore = create<LlmState & LlmActions>()(
  persist(
    (set, get) => ({
      ...initial,

      setStorageMode: (mode) => {
        const prev = get().storageMode;
        if (prev === mode) return;
        catchUp();
        // Keys another tab saved on the device stay there beside this tab's.
        const saved = mode === "device" ? deviceCopy()?.state : undefined;
        // BUG-W15: synchronous migration. The old flow was: setState
        // (state with new mode), THEN removeItem from old, THEN persist
        // middleware async-writes to new. Between steps 2 and 3 both
        // storages were empty — a fast tab-close in that window lost the
        // user's keys entirely. New order:
        //   1. Read the current persisted blob from the OLD storage.
        //   2. Patch the storageMode inside it.
        //   3. Write the patched blob to the NEW storage.
        //   4. Remove from OLD storage.
        //   5. setState so future writes route to NEW storage.
        // Each step is synchronous; no empty-both window.
        if (typeof window !== "undefined") {
          const oldStorage = prev === "device" ? localStorage : sessionStorage;
          const newStorage = mode === "device" ? localStorage : sessionStorage;
          try {
            const raw = oldStorage.getItem(STORE_KEY);
            if (raw) {
              let patched = raw;
              try {
                const parsed = JSON.parse(raw) as { state?: Record<string, unknown> };
                if (parsed?.state) {
                  parsed.state.storageMode = mode;
                  if (saved) {
                    const own = parsed.state.providers as LlmState["providers"] | undefined;
                    parsed.state.providers = { ...saved.providers, ...own };
                  }
                  patched = JSON.stringify(parsed);
                }
              } catch {
                /* keep raw if not parseable */
              }
              newStorage.setItem(STORE_KEY, patched);
              oldStorage.removeItem(STORE_KEY);
            }
          } catch {
            /* quota / private mode — proceed; the persist write below
               will still attempt to populate the new storage. */
          }
        }
        // Update the in-memory state so the next persist cycle aligns.
        set((s) => ({
          storageMode: mode,
          ...(saved
            ? {
                providers: { ...saved.providers, ...s.providers },
                activeProvider: s.activeProvider ?? saved.activeProvider,
              }
            : {}),
        }));
      },

      setProvider: (id, apiKey, model) => {
        const trimmed = apiKey.trim();
        if (!trimmed) return;
        catchUp();
        set((s) => ({
          providers: { ...s.providers, [id]: { apiKey: trimmed, model } },
          // If this is the first configured provider, auto-activate it so the
          // user doesn't need a second click to get the Run button to appear.
          activeProvider: s.activeProvider ?? id,
          maxOutputTokens:
            s.providers[id]?.model === model ? s.maxOutputTokens : limitForNewModel(s),
        }));
      },

      removeProvider: (id) => {
        catchUp();
        const { storageMode, providers } = get();
        const key = providers[id]?.apiKey;
        set((s) => withoutProvider(s, id));
        // The same key saved on the device by another tab goes with it.
        const saved = storageMode === "session" ? deviceCopy() : null;
        if (!saved || !key || saved.state.providers[id]?.apiKey !== key) return;
        try {
          const state = { ...saved.state, ...withoutProvider(saved.state, id) };
          localStorage.setItem(STORE_KEY, JSON.stringify({ ...saved, state }));
        } catch {
          /* storage unavailable: nothing was saved there by this tab */
        }
      },

      setActiveProvider: (id) => {
        // Reject activating a provider the user hasn't configured — keeps
        // the run path from racing into a "no key" error.
        catchUp();
        if (id !== null && !get().providers[id]) return;
        set((s) => ({
          activeProvider: id,
          maxOutputTokens:
            id === null || id === s.activeProvider ? s.maxOutputTokens : limitForNewModel(s),
        }));
      },

      setMaxOutputTokens: (n) => {
        if (!Number.isFinite(n)) return;
        set({
          maxOutputTokens: Math.max(MIN_OUTPUT_TOKENS, Math.min(MAX_OUTPUT_TOKENS, Math.floor(n))),
          ownLimit: true,
        });
      },

      clearAll: () => {
        set({ providers: {}, activeProvider: null });
      },
    }),
    {
      name: STORE_KEY,
      storage: createJSONStorage(() => {
        if (typeof window === "undefined") return nullStorage();
        return adaptiveStorage;
      }),
      // Hydrated explicitly from AppShell after mount so the eager bundle
      // never reads window-only storage on the server pass.
      skipHydration: true,
    }
  )
);

otherTabs.follow<LlmState & LlmActions>({
  getInitialState: () => useLlmStore.getInitialState(),
  setState: (s) => useLlmStore.setState(s),
  persist: {
    // Only a tab that keeps its keys on the device shares them with others.
    hasHydrated: () =>
      useLlmStore.persist.hasHydrated() && useLlmStore.getState().storageMode === "device",
    rehydrate: () => useLlmStore.persist.rehydrate(),
  },
});

/** Convenience selector — returns the effective config for the active
 *  provider, or null if none. Used by the run panel and status chip. */
export function getActiveConfig(): {
  provider: ProviderId;
  apiKey: string;
  model: string;
} | null {
  const s = useLlmStore.getState();
  if (!s.activeProvider) return null;
  const cfg = s.providers[s.activeProvider];
  if (!cfg || !cfg.apiKey) return null;
  return { provider: s.activeProvider, apiKey: cfg.apiKey, model: cfg.model };
}
