"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { PEN_KIT, TOOL_CATALOG } from "../lib/tool-catalog";

/** This device's last tool from Tools (cleared by "Clear data"). */
export const RECENT_TOOL_KEY = "agile-toolkit:canvas-recent-tool";

/** What the dock's slot holds before anything has been picked. */
const FIRST: CanvasTool = "rect";

/** Tools with a slot of their own on the dock, and Pan, which no one draws with. */
const OWN_SLOT: ReadonlySet<CanvasTool> = new Set<CanvasTool>([
  "select",
  "hand",
  "sticky",
  "text",
  ...PEN_KIT,
]);

const useStore = create<{ tool: CanvasTool }>(() => ({ tool: FIRST }));

function read(): CanvasTool {
  try {
    const saved = window.localStorage.getItem(RECENT_TOOL_KEY);
    const known = TOOL_CATALOG.find((t) => t.id === saved);
    return known && !OWN_SLOT.has(known.id) ? known.id : FIRST;
  } catch {
    return FIRST;
  }
}

/**
 * The last tool picked that the thumb dock has no slot for: it takes the
 * dock's last tool slot, so a run of shapes, comments or connectors
 * doesn't go through Tools each time. Kept on this device.
 */
export function useRecentTool(): CanvasTool {
  const armed = useCanvasStore((s) => s.tool);
  const recent = useStore((s) => s.tool);
  useEffect(() => {
    useStore.setState({ tool: read() });
  }, []);
  useEffect(() => {
    if (OWN_SLOT.has(armed)) return;
    useStore.setState({ tool: armed });
    try {
      window.localStorage.setItem(RECENT_TOOL_KEY, armed);
    } catch {
      // Storage blocked: it lasts for this visit.
    }
  }, [armed]);
  return recent;
}
