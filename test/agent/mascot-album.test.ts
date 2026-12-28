/**
 * Amr's album (docs/mascot/album-sheets.json, A001 to A250): the spec, the files built
 * from it, the clips of the sheets he has to himself, and what picks them: his idle
 * fidgets, the cursor beside him, the hand that carries him. His friends' sheets are in
 * mascot-company.test.ts.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FRAMES, PACKS, type PackId } from "@/components/agent/mascot/mascot-packs";
import {
  ALBUM_ACTS,
  ALBUM_CLIPS,
  ALBUM_HOLDS,
  ALBUM_PASTIMES,
  ALBUM_SCENES,
  ARRIVALS,
  EDGE_AT,
  FIDGETS,
  ONCE_A_VISIT,
  PROPS,
  RISES,
  ROAMING,
  SIDED,
  TRAVEL,
  WITH_FRIENDS,
  runHome,
  stroll,
} from "@/components/agent/mascot/engine/album-clips";
import {
  ALBUM_THUMBS,
  ALBUM_THUMB_INDEX,
  ALBUM_TITLES,
} from "@/components/agent/mascot/engine/album-thumbs";
import { createCarry, type Hand } from "@/components/agent/mascot/engine/carry";
import { clipFrameAt, clipFrames, clipMs, type Clip } from "@/components/agent/mascot/engine/clips";
import { ACTS } from "@/components/agent/mascot/engine/company/scripts";
import {
  STAGE_COLUMNS,
  STAGE_SCALE,
  STAGE_SHEETS,
  type StageId,
  type StageSheet,
} from "@/components/agent/mascot/engine/company/stage-sheets";
import { FIDGET_GAP, LOOSEN, createFidgets } from "@/components/agent/mascot/engine/fidgets";
import {
  NEAR_PACKS,
  createFlutter,
  createNear,
  distanceTo,
  wayTo,
} from "@/components/agent/mascot/engine/near";
import { SCENES } from "@/components/agent/mascot/engine/scenes";
import { AHEAD } from "@/components/agent/mascot/engine/reaction-clips";
import { clipPacks } from "@/components/agent/mascot/engine/sprite-poses";

interface Sheet {
  id: string;
  pack: string;
  title: string;
  kind: string;
  who: string[];
  sha256: string;
}
const spec = JSON.parse(
  readFileSync(path.join(process.cwd(), "docs/mascot/album-sheets.json"), "utf8")
) as { sheets: Sheet[] };
const SOLO = spec.sheets.filter((s) => s.kind === "solo");

const onDisk = (url: string) => readFileSync(path.join(process.cwd(), "public", url));
const hashOf = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 8);
/** A transparent WebP has a VP8X header: canvas size minus one, 24-bit LE. */
const canvas = (bytes: Buffer) => [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];

const byName = (rec: object) => Object.values(rec) as Clip[];
const CLIPS: Clip[] = [
  ...byName(ALBUM_ACTS),
  ...byName(ALBUM_HOLDS),
  ...ALBUM_CLIPS,
  ...byName(RISES),
  ...ALBUM_SCENES.map(([, c]) => c),
];

describe("the album's spec", () => {
  it("is 250 sheets in order, each taken in from one drawing", () => {
    expect(spec.sheets.map((s) => s.id)).toEqual(
      Array.from({ length: 250 }, (_, i) => `A${String(i + 1).padStart(3, "0")}`)
    );
    expect(new Set(spec.sheets.map((s) => s.sha256)).size).toBe(250);
    for (const s of spec.sheets) {
      expect(s.pack).toBe(s.id.toLowerCase());
      expect(s.sha256, s.id).toMatch(/^[0-9a-f]{64}$/);
      expect(s.title.length, s.id).toBeGreaterThan(2);
      expect(s.who.length, s.id).toBeGreaterThan(0);
    }
  });

  it("carries nothing of the brief the drawings were made from", () => {
    const allowed = new Set(Object.keys(spec.sheets.reduce((all, s) => ({ ...all, ...s }), {})));
    for (const word of ["prompt", "draw", "beat", "beats", "scene", "look", "faces"])
      expect(allowed.has(word), word).toBe(false);
  });

  it("ships every sheet: his own as packs of eight, the ones with company for the stage", () => {
    for (const s of SOLO) {
      expect(PACKS, s.id).toHaveProperty(s.pack);
      expect(PACKS[s.pack as PackId].frames, s.id).toBe(8);
      for (let i = 1; i <= 8; i++) expect(FRAMES, s.id).toHaveProperty([`${s.pack}.${i}`]);
    }
    expect(Object.keys(STAGE_SHEETS).sort()).toEqual(
      spec.sheets.filter((s) => s.kind !== "solo").map((s) => s.pack)
    );
  });
});

describe("the stage sheets", () => {
  it.each(Object.entries(STAGE_SHEETS) as Array<[StageId, StageSheet]>)(
    "%s is committed, named after its bytes, eight cells of the size it says",
    (_id, sheet) => {
      const bytes = onDisk(sheet.src);
      expect(sheet.src).toContain(`.${hashOf(bytes)}.webp`);
      expect(bytes.length).toBe(sheet.bytes);
      expect(bytes.length).toBeLessThan(420 * 1024);
      expect(canvas(bytes)).toEqual([sheet.w * STAGE_COLUMNS, sheet.h * 2]);
      expect(sheet.floor).toBeLessThanOrEqual(sheet.h / STAGE_SCALE);
      expect(sheet.tall).toBeLessThanOrEqual(sheet.floor + 1);
    }
  );
});

describe("the album's little pictures", () => {
  it("are one atlas named after its bytes, a cell for every scene the tab lists", () => {
    const bytes = onDisk(ALBUM_THUMBS.src);
    expect(ALBUM_THUMBS.src).toContain(`.${hashOf(bytes)}.webp`);
    expect(bytes.length).toBe(ALBUM_THUMBS.bytes);
    expect(bytes.length).toBeLessThan(420 * 1024);
    const { cell, columns, rows } = ALBUM_THUMBS;
    expect(canvas(bytes)).toEqual([cell.w * columns, cell.h * rows]);
    const cells = Object.values(ALBUM_THUMB_INDEX);
    expect(new Set(cells).size).toBe(cells.length);
    expect(Math.max(...cells)).toBeLessThan(columns * rows);
  });

  it("show scenes that are there, with a title for each he does alone", () => {
    for (const name of Object.keys(ALBUM_THUMB_INDEX)) {
      if (ACTS.has(name as StageId)) continue;
      expect(SCENES, name).toHaveProperty([name]);
      expect(ALBUM_TITLES[name], name).toBeTruthy();
    }
  });
});

describe("the album's clips", () => {
  it("show only pictures there are, and pass no quicker than an eye follows", () => {
    for (const c of CLIPS) {
      for (const f of clipFrames(c)) {
        if (!f.startsWith("base:")) expect(FRAMES, `${c.name}: ${f}`).toHaveProperty([f]);
      }
      for (const st of [...c.steps, ...(c.loop ?? [])])
        expect(st.ms, c.name).toBeGreaterThanOrEqual(35);
      expect(clipFrames(c), c.name).toContain(c.still);
    }
  });

  it("have every sheet of his played somewhere", () => {
    const used = new Set<string>([
      ...CLIPS.flatMap(clipPacks),
      ...[stroll(100), stroll(-100)].flatMap(clipPacks),
      ...[runHome(200, () => true), runHome(-200, () => true)].flatMap(clipPacks),
      ...NEAR_PACKS,
      ...Object.values(AHEAD).flat(),
    ]);
    expect(SOLO.map((s) => s.pack).filter((p) => !used.has(p))).toEqual([]);
  });

  it("keep him on his spot, except the ones that walk or go to an edge, which bring him back", () => {
    for (const [name, c] of ALBUM_SCENES) {
      const end = clipFrameAt(c, clipMs(c));
      const spots: Array<[number, number]> = [];
      for (let t = 0; t <= clipMs(c); t += 40) {
        const { x, y } = clipFrameAt(c, t);
        spots.push([x, y]);
      }
      const moves = spots.some(([x, y]) => Math.abs(x) > 0.5 || Math.abs(y) > 0.5);
      const travels = /^(travel|arrive)\./.test(name);
      if (!travels) expect(moves, name).toBe(ROAMING.has(name));
      if (!name.startsWith("travel.")) {
        expect(Math.abs(end.x), name).toBeLessThan(1);
        expect(Math.abs(end.y), name).toBeLessThan(1);
      }
    }
    for (const c of [...byName(FIDGETS), ...byName(WITH_FRIENDS), ...byName(RISES)])
      for (const st of [...c.steps, ...(c.loop ?? [])]) expect(st.vx ?? 0, c.name).toBe(0);
  });

  it("have a left-hand version of each scene that has a side", () => {
    SIDED.forEach((name) => {
      expect(SCENES, name).toHaveProperty([name]);
      expect(SCENES, name).toHaveProperty([`${name}.left`]);
    });
    expect(EDGE_AT.left).toBeLessThan(0);
    expect(EDGE_AT.right).toBeGreaterThan(0);
  });

  it("pass the time only with scenes there are, on a prop that's there", () => {
    const names = [...Object.values(ALBUM_PASTIMES).flat(), ...ONCE_A_VISIT];
    for (const name of names) expect(SCENES, name).toHaveProperty([name]);
    for (const name of Object.keys(PROPS))
      expect(
        CLIPS.map((c) => c.name),
        name
      ).toContain(name);
    expect(Object.keys(TRAVEL).length).toBeGreaterThan(0);
    expect(Object.keys(ARRIVALS).length).toBeGreaterThan(0);
  });

  it("walk as far as they're told, either way, and stop", () => {
    for (const distance of [13, 60, 180, -13, -60, -180]) {
      const c = stroll(distance);
      expect(clipFrameAt(c, clipMs(c)).x).toBeCloseTo(distance, 3);
      expect(clipFrameAt(c, 0).x).toBeCloseTo(0, 5);
      let last = 0;
      for (let t = 0; t < clipMs(c); t += 20) {
        const { x } = clipFrameAt(c, t);
        expect((x - last) * Math.sign(distance)).toBeGreaterThanOrEqual(-0.001);
        last = x;
      }
    }
  });

  it("run home from wherever he had got to, on the sheets that are in", () => {
    for (const x of [240, -240, 30, -30]) {
      for (const ready of [true, false]) {
        const c = runHome(x, () => ready);
        expect(clipFrameAt(c, 0).x).toBeCloseTo(x, 0);
        expect(Math.abs(clipFrameAt(c, clipMs(c)).x)).toBeLessThan(0.5);
        expect(clipPacks(c)).toEqual([ready ? (x < 0 ? "a060" : "a061") : x < 0 ? "a003" : "a053"]);
      }
    }
  });
});

describe("his fidgets", () => {
  it("come one at a time, well apart, and never the same twice running", () => {
    let roll = 0;
    const f = createFidgets(() => (roll = (roll + 0.37) % 1));
    const seen: Array<[number, string]> = [];
    for (let t = 0; t < 10 * 60_000; t += 250) {
      const pick = f.next(t);
      if (pick) seen.push([t, pick]);
    }
    expect(seen.length).toBeGreaterThan(15);
    seen.slice(1).forEach(([t, name], i) => {
      expect(t - seen[i][0]).toBeGreaterThanOrEqual(FIDGET_GAP.min);
      expect(name).not.toBe(seen[i][1]);
    });
    expect(seen.filter(([, name]) => name === "nose").length).toBeLessThanOrEqual(1);
    for (const [, name] of seen) expect(FIDGETS).toHaveProperty(name);
  });

  it("wait while somebody types, reads on, or he's busy", () => {
    const f = createFidgets(() => 0);
    f.key(10_000);
    expect(f.next(FIDGET_GAP.min + 100)).toBeNull();
    f.scroll(20_000);
    expect(f.next(20_500)).toBeNull();
    f.busy(24_000);
    expect(f.next(26_000)).toBeNull();
    expect(f.next(29_100)).not.toBeNull();
  });

  it("shake his arms loose after a long stretch of the visitor's typing", () => {
    const f = createFidgets(() => 0.5);
    for (let i = 0; i < LOOSEN.keys; i++) f.key(i * 200);
    const last = (LOOSEN.keys - 1) * 200;
    expect(f.next(last + 1000)).toBeNull();
    expect(f.next(last + LOOSEN.restMs + 10)).toBe("loosen");
    expect(f.next(last + LOOSEN.restMs + 20)).toBeNull();
  });
});

describe("a cursor beside him", () => {
  const box = { left: 500, top: 300, width: 100, height: 140 };

  it("is met on the side it's on, and he straightens up when it goes", () => {
    const sides: Array<[number, number, string]> = [
      [440, 340, "a086.4"],
      [660, 340, "a085.8"],
      [550, 230, "a094.4"],
      [550, 480, "a094.8"],
    ];
    for (const [x, y, held] of sides) {
      const near = createNear();
      near.move(x, y, 0, box);
      let frame = null;
      for (let t = 0; t < 900; t += 30) frame = near.frame(t) ?? frame;
      expect(frame, held).toBe(held);
      near.move(x, y - 1000, 1000, box);
      for (let t = 1000; t < 1600; t += 30) frame = near.frame(t);
      expect(frame, held).toBeNull();
    }
  });

  it("gets nothing from him on its way past, on him, or left lying there", () => {
    const passing = createNear();
    passing.move(100, 340, 0, box);
    passing.move(440, 340, 100, box);
    expect(passing.frame(200)).toBeNull();
    const on = createNear();
    on.move(550, 340, 0, box);
    expect(on.frame(200)).toBeNull();
    const left = createNear();
    left.move(440, 340, 0, box);
    expect(left.frame(100)).not.toBeNull();
    let frame = left.frame(4600);
    for (let t = 4600; t < 5400; t += 30) frame = left.frame(t);
    expect(frame).toBeNull();
    left.move(441, 340, 6000, box); // hardly a move
    expect(left.frame(6100)).toBeNull();
    left.move(460, 350, 6500, box);
    expect(left.frame(6600)).not.toBeNull();
  });

  it("is measured from his edge, and doesn't have him dither at a border", () => {
    expect(distanceTo(box, 550, 350)).toBe(0);
    expect(distanceTo(box, 470, 260)).toBe(50);
    expect(wayTo(box, 548, 350)).toBe("left");
    expect(wayTo(box, 553, 350, "left")).toBe("left");
    expect(wayTo(box, 553, 350)).toBe("right");
  });

  it("is a tease once it has turned back on itself often enough, and not again soon", () => {
    const f = createFlutter();
    const wave = (from: number) =>
      Array.from({ length: 14 }, (_, i) => f.sample(i % 2 ? 420 : 480, 350, from + i * 120, box));
    expect(wave(0).filter(Boolean)).toHaveLength(1);
    expect(wave(4000).filter(Boolean)).toHaveLength(0);
    expect(wave(60_000).filter(Boolean)).toHaveLength(1);
  });
});

describe("in your hand", () => {
  const still: Hand = { vx: 0, vy: 0, against: null };
  const all = (): boolean => true;
  const sheetOf = (f: string | undefined) => f?.split(".")[0];
  /** Hold him so for a while from `t`, and say what he shows at the end. */
  const hold = (
    c: ReturnType<typeof createCarry>,
    t: number,
    ms: number,
    hand: Hand,
    ready: (pack: PackId) => boolean = all
  ) => {
    let last = null;
    for (let at = t; at <= t + ms; at += 16) last = c.frame(at, hand, ready);
    return last;
  };

  it("is picked up, then looks at the view", () => {
    const c = createCarry(0);
    expect(sheetOf(hold(c, 0, 100, still)?.f)).toBe("a021");
    expect(sheetOf(hold(c, 116, 2000, still)?.f)).toBe("a022");
  });

  it("trails his legs the way he's carried, runs on air, swims in the end", () => {
    const c = createCarry(0);
    hold(c, 0, 1500, still);
    expect(hold(c, 1516, 400, { ...still, vx: 400 })?.f).toMatch(/^a023\.[1-4]$/);
    expect(hold(c, 1932, 500, { ...still, vx: -400 })?.f).toMatch(/^a023\.[5-8]$/);
    expect(sheetOf(hold(c, 2500, 400, { ...still, vx: 700, vy: -1100 })?.f)).toBe("a024");
    expect(sheetOf(hold(c, 5000, 600, { ...still, vx: 300 })?.f)).toBe("a025");
  });

  it("is shaken by a shake, and shows it afterwards", () => {
    const c = createCarry(0);
    hold(c, 0, 1500, still);
    let t = 1516;
    for (let i = 0; i < 6; i++, t += 116) hold(c, t, 100, { ...still, vx: i % 2 ? 900 : -900 });
    expect(c.frame(t, { ...still, vx: 900 }, all)?.f).toMatch(/^a026\.[1-4]$/);
    expect(hold(c, t + 16, 1500, still)?.f).toMatch(/^a026\.[5-8]$/);
  });

  it("is squashed against the side he's pushed to", () => {
    for (const against of ["left", "right"] as const) {
      const c = createCarry(0);
      hold(c, 0, 1500, still);
      const p = hold(c, 1516, 700, { ...still, against });
      expect(p?.f).toBe(against === "left" ? "a158.4" : "a158.8");
      expect(Math.sign(p!.x)).toBe(against === "left" ? -1 : 1);
    }
  });

  it("makes do with the sheets that are in, and with none of them", () => {
    const only = (p: PackId): boolean => p === "a022";
    expect(sheetOf(hold(createCarry(0), 0, 900, { ...still, vx: 900 }, only)?.f)).toBe("a022");
    expect(hold(createCarry(0), 0, 900, still, () => false)).toBeNull();
  });
});
