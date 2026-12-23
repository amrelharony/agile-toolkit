import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * What the wheel does on the board, by what turned it.
 *
 * A mouse's wheel zooms about the pointer; a trackpad's two fingers move
 * the board, any way, and its pinch zooms. Both arrive as the same wheel
 * event, and the board used to zoom for all of them: on a trackpad there
 * was no way to move the board but Space and a drag.
 */
export type WheelDevice = "mouse" | "trackpad";

/** The Board menu's Scrolling: told apart by the board, or as the person says. */
export type WheelMode = "auto" | WheelDevice;

export const WHEEL_MODES: readonly { mode: WheelMode; label: string }[] = [
  { mode: "auto", label: "Detect mouse or trackpad" },
  { mode: "mouse", label: "Mouse: wheel zooms" },
  { mode: "trackpad", label: "Trackpad: scroll moves the board" },
];

/** This device's, never synced: another one has another mouse. */
export const useWheelMode = create<{ mode: WheelMode; setMode: (mode: WheelMode) => void }>()(
  persist((set) => ({ mode: "auto", setMode: (mode) => set({ mode }) }), {
    name: "agile-toolkit:canvas-wheel",
    merge: (saved, current) => {
      const mode = (saved as { mode?: unknown } | undefined)?.mode;
      return WHEEL_MODES.some((m) => m.mode === mode)
        ? { ...current, mode: mode as WheelMode }
        : current;
    },
  })
);

/** Events closer together than this are one scroll, by one device. */
const SAME_SCROLL_MS = 250;
/** A first event this big is a wheel's notch: two fingers start slowly. */
const NOTCH_PX = 50;
/** The least a Mac turns a mouse's wheel, and every slow turn a multiple of it. */
const MAC_NOTCH = 4.000244140625;

type WheelLike = Pick<WheelEvent, "deltaMode" | "deltaX" | "deltaY" | "shiftKey"> & {
  wheelDeltaY?: number;
};

/** What a scroll's first event says turned it. No browser says so outright. */
export function wheelDevice(e: WheelLike): WheelDevice {
  // Lines or pages, not pixels: only a mouse's (Firefox).
  if (e.deltaMode !== 0) return "mouse";
  // Shift turns a wheel's notch sideways; otherwise only fingers go across.
  const across = Math.abs(e.deltaX);
  if (across > 0 && !e.shiftKey) return "trackpad";
  const d = Math.max(Math.abs(e.deltaY), across);
  if (d >= NOTCH_PX) return "mouse";
  if (d > 0 && !Number.isInteger(d) && Number.isInteger(d / MAC_NOTCH)) return "mouse";
  // Chrome's older measure: 120 to a notch, but 3 to a trackpad's pixel.
  const old = Math.abs(e.wheelDeltaY ?? 0);
  if (old > 0 && old % 120 === 0 && old !== d * 3) return "mouse";
  return "trackpad";
}

/**
 * wheelDevice for a run of events: a scroll keeps the device its first
 * event told, however fast it gets or slowly it ends.
 */
export function createWheelReader(): (e: WheelLike, at: number) => WheelDevice {
  let device: WheelDevice = "mouse";
  let last = -Infinity;
  return (e, at) => {
    if (at - last > SAME_SCROLL_MS) device = wheelDevice(e);
    last = at;
    return device;
  };
}
