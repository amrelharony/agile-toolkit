/**
 * The reaction sheets R01–R20 (docs/mascot/reaction-sheets.json) against the clips
 * that play them (engine/reaction-clips.ts), the manifest, and the brief ChatGPT
 * draws them from. It holds before any sheet is in, and as they come back one by one.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FRAMES, PACKS } from "@/components/agent/mascot/mascot-packs";
import {
  ACT_CLIPS,
  HOLD_CLIPS,
  clipFrames,
  clipMs,
  type Clip,
} from "@/components/agent/mascot/engine/clips";
import {
  ACT_UPGRADES,
  AHEAD,
  HOLD_UPGRADES,
  MICRO_UPGRADES,
  STAND_INS,
} from "@/components/agent/mascot/engine/reaction-clips";
import { SCENES } from "@/components/agent/mascot/engine/scenes";
import { POSES, clipShipped } from "@/components/agent/mascot/engine/sprite-poses";
import spec from "../../docs/mascot/reaction-sheets.json";

interface Slot {
  id: string;
  beat: string;
  face?: number;
  place?: string;
}
const SHEETS = spec.sheets as {
  id: string;
  pack: string;
  file: string;
  title: string;
  rows: string[];
  reactions: string[];
  sha256: string | null;
  slots: Slot[];
}[];

/** Every drawn clip, by the name of what it plays for. */
const EVERY: [string, Clip][] = [ACT_UPGRADES, HOLD_UPGRADES, MICRO_UPGRADES].flatMap(
  (m) => Object.entries(m) as [string, Clip][]
);
const packOf = (frame: string) => frame.split(".")[0];
const isSheetFrame = (frame: string) => /^r\d\d\./.test(frame);
const isAlbumFrame = (frame: string) => /^a\d{3}\./.test(frame);
/** The ones on these sheets, and the ones on the album's that came after them. */
const DRAWN = EVERY.filter(([, c]) => clipFrames(c).some(isSheetFrame));
const ALBUM = EVERY.filter(([, c]) => clipFrames(c).some(isAlbumFrame));

describe("the reaction sheets", () => {
  it("asks for well over a hundred new sprites, eight to a sheet", () => {
    expect(SHEETS).toHaveLength(20);
    for (const s of SHEETS) expect(s.slots, s.id).toHaveLength(8);
    expect(SHEETS.flatMap((s) => s.slots)).toHaveLength(160);
  });

  it("numbers sheets, packs, files and frames the same way, clashing with nothing", () => {
    SHEETS.forEach((s, i) => {
      const n = String(i + 1).padStart(2, "0");
      expect(s.id).toBe(`R${n}`);
      expect(s.pack).toBe(`r${n}`);
      expect(s.file).toMatch(new RegExp(`^R${n}-[a-z-]+\\.png$`));
      expect(s.slots.map((x) => x.id)).toEqual(s.slots.map((_, k) => `r${n}.${k + 1}`));
      expect(s.rows).toHaveLength(2);
    });
    expect(spec.batches.flatMap((b) => b.sheets)).toEqual(SHEETS.map((s) => s.id));
  });

  it("points only at faces the private face sheet has", () => {
    const faces = new Set(spec.faces.map((f) => f.n));
    expect(faces.size).toBe(20);
    for (const slot of SHEETS.flatMap((s) => s.slots)) {
      if (slot.face !== undefined) expect(faces.has(slot.face), slot.id).toBe(true);
      if (slot.place !== undefined) expect(["sheet", "slot"], slot.id).toContain(slot.place);
    }
  });

  it("draws nothing that isn't played, and plays nothing that isn't drawn", () => {
    const played = new Set(DRAWN.flatMap(([, c]) => clipFrames(c)).filter(isSheetFrame));
    expect(Array.from(played).sort()).toEqual(
      SHEETS.flatMap((s) => s.slots.map((x) => x.id)).sort()
    );
  });

  it("names on each sheet exactly the reactions that play it", () => {
    for (const s of SHEETS) {
      const users = DRAWN.filter(([, c]) => clipFrames(c).some((f) => packOf(f) === s.pack));
      expect(users.map(([name]) => name).sort(), s.id).toEqual([...s.reactions].sort());
    }
  });

  it("ships a sheet exactly when one is on record, whole", () => {
    for (const s of SHEETS) {
      expect(s.pack in PACKS, s.id).toBe(s.sha256 !== null);
      for (const x of s.slots) expect(x.id in FRAMES, x.id).toBe(s.sha256 !== null);
      if (s.sha256 !== null) expect(s.sha256, s.id).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("is in the brief ChatGPT reads, line for line", () => {
    const brief = readFileSync(
      path.join(process.cwd(), "docs", "mascot", "AMR-REACTIONS-CHATGPT.md"),
      "utf8"
    );
    for (const s of SHEETS) {
      expect(brief, s.id).toContain(`Save as \`${s.file}\`.`);
      s.slots.forEach((x, i) => expect(brief, x.id).toContain(`${i + 1}. ${x.beat}`));
    }
  });
});

describe("the drawn versions", () => {
  // He sits down on the album's pictures, and stays sitting on these.
  it.each(DRAWN.filter((d) => !ALBUM.includes(d)))(
    "%s keeps to one sheet, moves nobody, and has a still of its own",
    (_n, c) => {
      expect(c.name).toMatch(/^drawn:/);
      const frames = clipFrames(c);
      expect(new Set(frames.filter(isSheetFrame).map(packOf)).size).toBe(1);
      expect(frames).toContain(c.still);
      expect(isSheetFrame(c.still)).toBe(true);
      for (const st of [...c.steps, ...(c.loop ?? [])]) {
        expect(st.vx).toBeUndefined();
        expect(st.ms).toBeGreaterThanOrEqual(120); // never a flicker
      }
      expect(POSES).toHaveProperty([c.fallback]);
    }
  );

  it("is on a sheet of these or on the album's; only sitting takes from both", () => {
    expect(EVERY.filter((d) => !DRAWN.includes(d) && !ALBUM.includes(d))).toEqual([]);
    expect(DRAWN.filter((d) => ALBUM.includes(d)).map(([name]) => name)).toEqual(["sitting"]);
  });

  it.each(ALBUM)("%s is the album's, moves nobody, and has a still of its own", (_n, c) => {
    expect(c.name).toMatch(/^drawn:/);
    const frames = clipFrames(c);
    expect(frames.every((f) => isAlbumFrame(f) || isSheetFrame(f))).toBe(true);
    expect(frames).toContain(c.still);
    for (const st of [...c.steps, ...(c.loop ?? [])]) {
      expect(st.vx).toBeUndefined();
      expect(st.ms).toBeGreaterThanOrEqual(70); // ten to fourteen pictures a second at most
    }
    expect(POSES).toHaveProperty([c.fallback]);
  });

  it("acts each reaction out in several pictures, and gives the stage back in good time", () => {
    for (const [name, c] of Object.entries(ACT_UPGRADES) as [string, Clip][]) {
      expect(new Set(clipFrames(c)).size, name).toBeGreaterThanOrEqual(2);
      expect(clipMs(c), name).toBeGreaterThan(400);
      // A landing off a throw and a wake from deep sleep are the album's longest.
      expect(clipMs(c), name).toBeLessThanOrEqual(isAlbumFrame(clipFrames(c)[0]) ? 5200 : 4300);
    }
  });

  it("takes no name a clip or a scene of today has, so no ink or lid lands on it", () => {
    const today = new Set(
      [...Object.values(ACT_CLIPS), ...Object.values(HOLD_CLIPS), ...Object.values(SCENES)].map(
        (c) => c.name
      )
    );
    const names = EVERY.map(([, c]) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(today.has(n), n).toBe(false);
  });

  it("borrows only frames that ship already from outside its sheets", () => {
    for (const [, c] of EVERY) {
      for (const f of clipFrames(c)) if (!isSheetFrame(f)) expect(FRAMES).toHaveProperty([f]);
    }
  });

  it("is held back until every frame of it has shipped", () => {
    for (const [name, c] of DRAWN) {
      const all = clipFrames(c).every((f) => f in FRAMES);
      expect(clipShipped(c), name).toBe(all);
    }
  });

  it("gives every new reaction a drawing, and a stand-in that isn't new itself", () => {
    for (const [name, standIn] of Object.entries(STAND_INS)) {
      expect(ACT_UPGRADES, name).toHaveProperty([name]);
      if (standIn !== null) expect(standIn in STAND_INS, name).toBe(false);
    }
  });

  it("fetches ahead only sheets there are", () => {
    // And each at a moment something calls (the sprite, the senses or the idle ladder).
    const callers = ["mascot-sprite.tsx", "engine/senses.ts", "engine/idle.ts"]
      .map((f) => readFileSync(path.join(process.cwd(), "src/components/agent/mascot", f), "utf8"))
      .join("\n");
    for (const moment of Object.keys(AHEAD))
      expect(callers, moment).toMatch(new RegExp(`(loadA|\\.a)head\\??\\.?\\("${moment}"\\)`));
    for (const sheets of Object.values(AHEAD)) {
      for (const p of sheets) expect(PACKS, p).toHaveProperty(p);
    }
  });
});
