import type { MascotReaction } from "@/lib/agent/mascot/store";
import { VISITOR_MOTION, type VisitorId } from "../visitor-data";

// Only a mounted sprite may opt in. No page listeners or visitor data.
type Gate = (id: VisitorId, hook: string) => boolean;
let active: Gate | undefined;
const indices = new Map<string, number>();
const variants = new Map<string, VisitorId[]>();
for (const { id, hook } of VISITOR_MOTION) {
  if (hook !== "manual") variants.set(hook, [...(variants.get(hook) ?? []), id]);
}

export function mountVisitorMotion(allow: Gate) {
  active = allow;
  return () => {
    if (active === allow) {
      active = undefined;
      indices.clear();
    }
  };
}

// Keep the incumbent artwork in the rotation. The caller's original timing,
// queues, event eligibility and interruption rules stay in control.
export function visitorVariant(hook: string): VisitorId | undefined {
  const group = variants.get(hook);
  if (!active || !group) return;
  const i = indices.get(hook) ?? 0;
  if (i === group.length) {
    indices.set(hook, 0);
    return;
  }
  // A cold sheet hasn't had its turn yet. Keep it next in line.
  if (!active(group[i], hook)) return;
  indices.set(hook, i + 1);
  return group[i];
}

// Replace only the art, retaining the original action for sound, priority
// and interruption. Explicit scene requests must never be redirected here.
export function visitorArt(r: MascotReaction): MascotReaction {
  if (r.startsWith("scene:")) return r;
  const id = visitorVariant(`act:${r}`);
  return id ? `scene:${id}` : r;
}
