/**
 * The reaction sheets come back a few at a time. With only some of them in
 * (R01–R05 and R11 here), a new reaction whose own sheet is still out plays the
 * drawn version of its stand-in, the same as the reaction it stands in for.
 */

import { describe, expect, it, vi } from "vitest";

const { IN } = vi.hoisted(() => ({ IN: ["r01", "r02", "r03", "r04", "r05", "r11"] }));

vi.mock("@/components/agent/mascot/mascot-packs", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/agent/mascot/mascot-packs")>();
  const { default: spec } = await import("../../docs/mascot/reaction-sheets.json");
  const reaction = new Set<string>(spec.sheets.map((s) => s.pack));
  const keep = (id: string) => !reaction.has(id.split(".")[0]);
  const PACKS: Record<string, unknown> = Object.fromEntries(
    Object.entries(real.PACKS).filter(([id]) => keep(id))
  );
  const FRAMES: Record<string, unknown> = Object.fromEntries(
    Object.entries(real.FRAMES).filter(([id]) => keep(id))
  );
  for (const s of spec.sheets.filter((x) => IN.includes(x.pack))) {
    PACKS[s.pack] = { src: s.pack, src2x: s.pack, frames: 8, bytes: 1, bytes2x: 1 };
    s.slots.forEach((x, i) => (FRAMES[x.id] = [s.pack, i]));
  }
  return { ...real, PACKS, FRAMES };
});

import { actVersion, ahead, reactionPlays } from "@/components/agent/mascot/engine/sprite-poses";

const input = { reducedMotion: false, ready: () => true };
const clipOf = (r: Parameters<typeof actVersion>[0]) => actVersion(r, input).clip?.name;

describe("with some of the reaction sheets in", () => {
  it("plays the stand-in's drawn version while a reaction's own sheet is out", () => {
    expect(clipOf("online")).toBe("drawn:yes");
    expect(clipOf("praise")).toBe("drawn:cheer");
  });

  it("plays today's where neither is in", () => {
    expect(clipOf("offline")).toBe("downcast");
    expect(clipOf("gladly")).toBe("bow");
    expect(clipOf("welcome")).toBeUndefined(); // the live wave
  });

  it("lets a moment with no stand-in play only once its own sheet is in", () => {
    expect(reactionPlays("goodbye")).toBe(true); // R04
    expect(reactionPlays("passTime")).toBe(false); // R10
  });

  it("fetches ahead only what has shipped", () => {
    const ofTheseSheets = (when: Parameters<typeof ahead>[0]) =>
      ahead(when).filter((p) => p.startsWith("r"));
    expect(ofTheseSheets("later")).toEqual(["r01", "r02", "r04"]);
    expect(ofTheseSheets("hello")).toEqual([]);
  });
});
