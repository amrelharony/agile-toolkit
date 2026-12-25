/**
 * The Konami easter egg, for Amr's every-page chunk (mascot-assistant
 * installs the listener).
 *
 * The vanilla mascot also had terminal and chat commands. The toolkit has no
 * terminal and no chat: his scenes play from the Scenes tab (scenes-tab.tsx),
 * and the Konami listener is global.
 */

import { useMascotStore } from "@/lib/agent/mascot/store";

/**
 * The Konami sweep's colours, red to violet, as theme tokens rather than pure
 * neon hexes, so each step reads on the comic's paper, at night and in high
 * contrast.
 * Exported for tests.
 */
export const RAINBOW = [
  "var(--danger)",
  "var(--neon-amber)",
  "var(--warning)",
  "var(--success)",
  "var(--info)",
  "var(--accent3)",
] as const;

const KONAMI = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];

/**
 * Install the Konami-code listener. On the full sequence: spin + a rainbow aura
 * sweep + XP. Returns a cleanup fn.
 */
export function installKonami(onActivate?: () => void): () => void {
  let buf: string[] = [];
  const onKey = (e: KeyboardEvent) => {
    buf.push(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (buf.length > KONAMI.length) buf.shift();
    if (buf.length === KONAMI.length && KONAMI.every((k, i) => buf[i] === k)) {
      buf = [];
      konamiAction();
      onActivate?.();
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}

let rainbowIv: ReturnType<typeof setInterval> | null = null;

function konamiAction(): void {
  const store = useMascotStore.getState();
  store.queueReaction("spin");
  // Rainbow aura sweep, then revert to the mood colour. Cancel any in-flight
  // sweep first so a rapid second Konami doesn't race two intervals.
  if (rainbowIv) clearInterval(rainbowIv);
  let i = 0;
  rainbowIv = setInterval(() => {
    if (i >= RAINBOW.length) {
      if (rainbowIv) clearInterval(rainbowIv);
      rainbowIv = null;
      store.setAuraColor(null);
      return;
    }
    store.setAuraColor(RAINBOW[i]);
    i++;
  }, 200);
}
