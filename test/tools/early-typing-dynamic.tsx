/**
 * next/dynamic as the server renders it, for the whole-app early-typing
 * census: a component imported with `ssr: false` is left out of the server
 * HTML, and any other is rendered into it once its module has loaded (Next
 * waits for it while streaming the page; renderToString can't, so
 * `settleDynamic` loads what a render asked for and the census renders
 * again).
 *
 *   vi.mock("next/dynamic", async () => (await import("./early-typing-dynamic")).nextDynamic);
 */
import type { ComponentType } from "react";

type Slot = { load: () => unknown; comp: ComponentType<Record<string, unknown>> | null };
const asked = new Set<Slot>();

function dynamic(load: () => unknown, opts?: { ssr?: boolean }) {
  if (opts?.ssr === false) return () => null;
  const slot: Slot = { load, comp: null };
  return function DynamicDouble(props: Record<string, unknown>) {
    const Comp = slot.comp;
    if (Comp) return <Comp {...props} />;
    asked.add(slot);
    return null;
  };
}

export const nextDynamic = { default: dynamic };

/**
 * Loads every dynamic component the last render asked for. True when there
 * was one, so the page should be rendered again.
 */
export async function settleDynamic(): Promise<boolean> {
  if (asked.size === 0) return false;
  const slots = Array.from(asked);
  asked.clear();
  await Promise.all(
    slots.map(async (slot) => {
      const loaded = (await slot.load()) as
        | ComponentType<Record<string, unknown>>
        | { default: ComponentType<Record<string, unknown>> };
      slot.comp = typeof loaded === "function" ? loaded : loaded.default;
    })
  );
  return true;
}
