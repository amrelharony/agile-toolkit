/**
 * Amr and his friends out on the page (engine/outing): where on a page a scene fits, how
 * he gets there and home, and the clockwork that plays it. Pages here are plain boxes; the
 * layer that draws it is in mascot-outing-stage.test.tsx.
 */
import { describe, expect, it } from "vitest";
import {
  ACT_BY_CODE,
  PAGE_ACTS,
  amrIn,
  type PageAct,
} from "@/components/agent/mascot/engine/outing/acts";
import {
  chosen,
  outingKey,
  weightOf,
  type Asking,
} from "@/components/agent/mascot/engine/outing/choose";
import {
  along,
  createOuting,
  soles,
  type OutingFrame,
  type Stop,
  type Trip,
} from "@/components/agent/mascot/engine/outing/outing";
import {
  planOuting,
  type PlanContext,
  type Planned,
} from "@/components/agent/mascot/engine/outing/plan";
import { placesFor, whole } from "@/components/agent/mascot/engine/outing/place";
import { onCell, reelOf, shapeFor } from "@/components/agent/mascot/engine/outing/reel";
import {
  PAGE_SHEETS,
  type PageSheet,
  type PageSheetId,
} from "@/components/agent/mascot/engine/outing/sheets";
import type { PageView, Part, PartKind, Rect } from "@/components/agent/mascot/engine/outing/spots";

const rect = (left: number, top: number, w: number, h: number): Rect => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});
const part = (kind: PartKind, r: Rect, fixed = false): Part => ({ kind, rect: r, fixed, el: null });

/** A desktop page: header, a row of three cards with words in them, a button, a slider. */
function desktop(): PageView {
  const cards = [320, 620, 920].map((x) => part("card", rect(x, 420, 260, 180)));
  const button = part("primary", rect(330, 260, 200, 44));
  const slider = part("slider", rect(640, 280, 18, 18));
  const words = [320, 620, 920].map((x) => rect(x + 16, 440, 220, 60));
  return {
    w: 1280,
    h: 800,
    left: 200,
    top: 64,
    parts: [
      part("header", rect(200, 0, 1080, 64), true),
      button,
      slider,
      ...cards,
      part("bottom", rect(200, 800, 1080, 40), true),
    ],
    taken: [rect(200, 0, 1080, 64), button.rect, slider.rect, ...words, rect(330, 90, 400, 60)],
  };
}
const empty = (w = 1280, h = 800): PageView => ({ w, h, left: 0, top: 0, parts: [], taken: [] });

/** Even dice, the same every time. */
function dice(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
const HOME = { x: 1210, y: 800, scale: 0.6875 };
const ctx = (view: PageView, more: Partial<PlanContext> = {}): PlanContext => ({
  view,
  home: HOME,
  random: dice(),
  ...more,
});
const act = (code: string): PageAct => ACT_BY_CODE.get(code as PageSheetId)!;
const stopOf = (p: Planned): Stop => p.plan.legs.filter((l): l is Stop => l.kind === "stop").pop()!;

/** Every picture of an outing, one each 40 ms. */
function film(p: Planned, home = HOME, until = Infinity): OutingFrame[] {
  const run = createOuting(p.plan, { home: () => home }, 0);
  const out: OutingFrame[] = [];
  for (let t = 0; t < 90_000 && t < until; t += 40) {
    const f = run.frame(t);
    out.push(f);
    if (f.done) return out;
  }
  return out;
}

describe("a place on the page", () => {
  const view = desktop();

  it("is on the edge, with only blank paper behind the figures", () => {
    const { shape } = reelOf(act("b020"));
    const spots = placesFor(shape, view, { scale: 0.6875, random: dice() });
    expect(spots.length).toBeGreaterThan(2);
    for (const spot of spots) {
      expect(spot.y).toBe(spot.part.rect.top);
      expect(spot.x + shape.on[0] * spot.scale).toBeGreaterThanOrEqual(spot.part.rect.left);
      expect(spot.x + shape.on[1] * spot.scale).toBeLessThanOrEqual(spot.part.rect.right);
      const box = whole(shape.boxes);
      expect(spot.y + box.top * spot.scale).toBeGreaterThan(view.top);
      expect(spot.cover).toBeLessThanOrEqual(40);
    }
  });

  it("is none where words stand in the way, or the edge is too short", () => {
    const { shape } = reelOf(act("b020"));
    const full = { ...view, taken: [...view.taken, rect(200, 64, 1080, 736)] };
    expect(placesFor(shape, full, { scale: 0.6875 })).toEqual([]);
    const tiny = { ...view, parts: [part("card", rect(400, 420, 16, 40))] };
    expect(placesFor(shape, tiny, { scale: 0.6875 })).toEqual([]);
  });

  it("hangs him from the lower edge and stands him beside a small thing", () => {
    const hang = reelOf(act("b004")).shape;
    for (const s of placesFor(hang, view, { scale: 0.6875, random: dice() }))
      expect(s.y).toBe(s.part.rect.bottom);
    const beside = reelOf(act("b007")).shape;
    const [slider] = placesFor(beside, view, {
      scale: 0.6875,
      parts: view.parts.filter((p) => p.kind === "slider"),
    });
    expect(slider.y).toBe(298);
    expect([640, 658]).toContain(slider.x);
  });

  it("is by a small thing alone: not over what's next to it, nor over a wide one's words", () => {
    const { shape } = reelOf(act("b238"));
    const plus = part("plus", rect(600, 400, 36, 36));
    const alone = { ...empty(), parts: [plus], taken: [plus.rect] };
    expect(placesFor(shape, alone, { scale: 0.6875 })).toHaveLength(1);
    const next = { ...alone, taken: [plus.rect, rect(638, 400, 70, 36)] };
    expect(placesFor(shape, next, { scale: 0.6875 })).toEqual([]);
    const wide = part("button", rect(600, 400, 150, 40));
    const said = { ...empty(), parts: [wide], taken: [wide.rect, rect(616, 410, 118, 20)] };
    expect(placesFor(reelOf(act("b060")).shape, said, { scale: 0.6875 })).toEqual([]);
  });

  it("lets a chin hang over the edge, but not onto what's written under it", () => {
    const { shape } = reelOf(act("b065"));
    const deep = whole(shape.boxes).bottom * 0.6875;
    expect(deep).toBeGreaterThan(12);
    const field = part("field", rect(400, 400, 400, 40));
    const line = (top: number, w: number) => ({
      ...empty(),
      parts: [field],
      taken: [field.rect, rect(412, top, w, 20)],
    });
    expect(placesFor(shape, line(404, 376), { scale: 0.6875 })).toEqual([]);
    // Right of a short word there's room for it.
    const [spot] = placesFor(shape, line(404, 60), { scale: 0.6875 });
    expect(spot.x + whole(shape.boxes).left * spot.scale).toBeGreaterThan(460);
  });

  it("hangs a rope of the site's own from the part, never from the air beside it", () => {
    const reel = reelOf(act("b014"));
    const [, , col] = act("b014").thread!;
    const card = part("card", rect(500, 60, 260, 100));
    const random = dice();
    for (let i = 0; i < 40; i++) {
      const [s] = placesFor(reel.shape, { ...empty(), parts: [card] }, { scale: 0.6875, random });
      const sheet = PAGE_SHEETS.b014 as PageSheet;
      const rope = s.x + (reel.shots[0].x + onCell(sheet, col, 0)[0]) * s.scale;
      expect(rope).toBeGreaterThan(500);
      expect(rope).toBeLessThan(760);
    }
  });

  it("is smaller where there's less room, and never less than three quarters", () => {
    const { shape } = reelOf(act("b020"));
    const w = (shape.on[1] - shape.on[0]) * 0.6875;
    const narrow = { ...view, parts: [part("card", rect(600, 420, w * 0.95 + 24, 100))] };
    const [spot] = placesFor(shape, narrow, { scale: 0.6875 });
    expect(spot.scale).toBeLessThan(0.6875);
    expect(spot.scale).toBeGreaterThanOrEqual(0.6875 * 0.76);
  });
});

describe("an outing", () => {
  it.each(PAGE_ACTS.map((a) => [a.code, a] as const))(
    "%s plays from first to last wherever it's asked for",
    (_, a) => {
      for (const [view, home] of [
        [desktop(), HOME],
        [empty(390, 844), { x: 350, y: 844, scale: 0.5 }],
      ] as const) {
        const planned = planOuting(a, { ...ctx(view), home, asked: true })!;
        expect(planned).not.toBeNull();
        expect(planned.plan.away).toBe(amrIn(a));
        expect(planned.sheets).toContain(a.code);
        const frames = film(planned, home);
        expect(frames[frames.length - 1].done).toBe(true);
        expect(frames.length * 40).toBeLessThan(45_000);
        // Whoever it's about is seen, most of the time and all of the picture a number.
        const its = frames.filter((f) => f.pictures.some((p) => p.code === a.code));
        expect(its.length).toBeGreaterThan(20);
        for (const f of frames)
          for (const p of f.pictures) {
            for (const v of [p.x, p.y, p.k, p.opacity ?? 1]) expect(Number.isFinite(v)).toBe(true);
            expect(p.k).toBeLessThanOrEqual(home.scale + 1e-9);
          }
      }
    }
  );

  it("takes Amr from his corner to the scene and home again without a jump", () => {
    for (const code of ["b001", "b020", "b004", "b011", "b077", "b002"]) {
      for (let seed = 1; seed < 12; seed++) {
        const planned = planOuting(act(code), {
          ...ctx(desktop(), { asked: true }),
          random: dice(seed),
        })!;
        const { legs } = planned.plan;
        const trips = legs.filter((l): l is Trip => l.kind === "trip");
        expect(trips).toHaveLength(2);
        expect(trips[0].from).toBeNull();
        expect(trips[1].to).toBeNull();
        const stops = legs.filter((l): l is Stop => l.kind === "stop");
        const [to, from] = [trips[0].to!, trips[1].from!];
        expect(
          Math.hypot(to.x - soles(stops[0], "first").x, to.y - soles(stops[0], "first").y)
        ).toBeLessThan(1);
        const last = stops[stops.length - 1];
        expect(
          Math.hypot(from.x - soles(last, "last").x, from.y - soles(last, "last").y)
        ).toBeLessThan(1);
      }
    }
  });

  it("has him go down behind the edge first where a friend comes up with him", () => {
    const planned = planOuting(act("b030"), ctx(desktop(), { asked: true }))!;
    const [out, stop, home] = planned.plan.legs as [Trip, Stop, Trip];
    expect(stop.enter).toBe("rise");
    expect(stop.leave).toBe("sink");
    expect(out.dive?.at).toBe(stop.at.y);
    expect(home.emerge?.at).toBe(stop.at.y);
    // Behind the edge nothing of them shows below it.
    const frames = film(planned);
    const rising = frames.find((f) => f.leg === 1)!;
    expect(rising.pictures[0].clip).toEqual({ side: "below", at: stop.at.y });
  });

  it("flies every course from the one point to the other, on the screen's side of both", () => {
    const [a, b] = [
      { x: 1200, y: 800 },
      { x: 400, y: 300 },
    ];
    for (const course of ["sway", "line", "dash", "leap", "sink"] as const) {
      const [start, end] = [along(course, a, b, 0), along(course, a, b, 1)];
      expect(Math.hypot(start.x - a.x, start.y - a.y)).toBeLessThan(0.01);
      expect(Math.hypot(end.x - b.x, end.y - b.y)).toBeLessThan(0.01);
      for (let t = 0; t <= 1; t += 0.05) {
        const p = along(course, a, b, t);
        expect(p.x).toBeGreaterThan(330);
        expect(p.x).toBeLessThan(1270);
        expect(p.y).toBeGreaterThan(100);
        expect(p.y).toBeLessThan(840);
      }
    }
  });

  it("comes home to his corner wherever that is by then", () => {
    const planned = planOuting(act("b001"), ctx(desktop(), { asked: true }))!;
    let home = { ...HOME };
    const run = createOuting(planned.plan, { home: () => home }, 0);
    let last: OutingFrame | null = null;
    for (let t = 0; t < 60_000; t += 40) {
      const f = run.frame(t);
      if (f.done) break;
      if (f.leg === planned.plan.legs.length - 1) home = { ...HOME, y: 1100 };
      last = f;
    }
    const picture = last!.pictures[0];
    expect(picture.y).toBeGreaterThan(850);
  });

  it("is over soon when it's called off: down behind the edge, or out of sight in the air", () => {
    for (const code of ["b023", "b001", "b007", "b035", "b030"]) {
      const planned = planOuting(act(code), ctx(desktop(), { asked: true }))!;
      const total = film(planned).length * 40;
      for (const at of [200, total * 0.3, total * 0.6, total - 200]) {
        for (const how of ["soon", "fade", "now"] as const) {
          const run = createOuting(planned.plan, { home: () => HOME }, 0);
          let t = 0;
          for (; t < at; t += 40) run.frame(t);
          run.leave(t, how);
          const from = t;
          while (!run.over() && t - from < 5000) run.frame((t += 40));
          expect(t - from, `${code} ${how} at ${Math.round(at)}`).toBeLessThanOrEqual(
            how === "now" ? 0 : 700
          );
          expect(run.frame(t + 40).done).toBe(true);
        }
      }
    }
  });

  /** How tall what's to be seen of a picture is, px, behind its edge or not. */
  const seen = (f: OutingFrame): number => {
    const p = f.pictures[0];
    if (!p) return 0;
    const [left, top, right, bottom] = PAGE_SHEETS[p.code].box[p.slot - 1];
    let [t, b, l, r] = [p.y + top * p.k, p.y + bottom * p.k, p.x + left * p.k, p.x + right * p.k];
    if (p.clip?.side === "below") b = Math.min(b, p.clip.at);
    if (p.clip?.side === "above") t = Math.max(t, p.clip.at);
    if (p.clip?.side === "left") l = Math.max(l, p.clip.at);
    if (p.clip?.side === "right") r = Math.min(r, p.clip.at);
    return b > t && r > l ? Math.min(b - t, r - l) * (p.opacity ?? 1) : 0;
  };
  /** The joins at which somebody in full view isn't there a picture later, or the other way round. */
  const blinks = (frames: OutingFrame[]): string[] =>
    frames.flatMap((f, i) => {
      const [a, b] = [i ? seen(frames[i - 1]) : 0, seen(f)];
      const what = (x: OutingFrame) => x.pictures.map((p) => `${p.code}.${p.slot}`).join();
      // Home again he's his own figure, in the same place.
      if (f.done && i && frames[i - 1].away) return [];
      // Quickly down behind the edge is a move, not a blink.
      if (i && what(f) === what(frames[i - 1]) && f.pictures[0]?.clip) return [];
      return i && Math.min(a, b) < 9 && Math.max(a, b) > 42
        ? [`${what(frames[i - 1])} ${Math.round(a)} > ${what(f)} ${Math.round(b)}`]
        : [];
    });

  it("never has anybody blink out or in, coming, playing or going: all 250", () => {
    const bad: Record<string, string[]> = {};
    for (const a of PAGE_ACTS)
      for (const view of [desktop(), empty()])
        for (const seed of [7, 99]) {
          const p = planOuting(a, ctx(view, { asked: true, random: dice(seed) }))!;
          const run = createOuting(p.plan, { home: () => HOME }, 0);
          const frames: OutingFrame[] = [];
          for (let t = 0; t < 60_000 && !frames[frames.length - 1]?.done; t += 16)
            frames.push(run.frame(t));
          const found = blinks(frames);
          if (found.length) bad[a.code] = found;
          // One of him, all the way there and back: he doesn't fade.
          if (p.plan.away)
            for (const f of frames)
              if (f.pictures.some((x) => x.opacity !== undefined && x.opacity < 1))
                bad[a.code] = ["fades"];
        }
    expect(bad).toEqual({});
  });

  it("goes down or fades when it's called off in the middle, whatever the scene", () => {
    const bad: Record<string, string[]> = {};
    for (const a of PAGE_ACTS) {
      const p = planOuting(a, ctx(desktop(), { asked: true }))!;
      const before = p.plan.legs
        .slice(0, -1)
        .reduce((ms, l) => ms + (l.kind === "trip" ? l.ms : 0), 0);
      const run = createOuting(p.plan, { home: () => HOME }, 0);
      const frames: OutingFrame[] = [];
      let t = 0;
      for (; t < before + 2600; t += 16) run.frame(t);
      run.leave(t, "soon");
      for (; !run.over() && frames.length < 200; t += 16) frames.push(run.frame(t));
      const found = blinks(frames);
      if (found.length) bad[a.code] = found;
    }
    expect(bad).toEqual({});
  });

  it("stays on a phone's screen, with a part of its own if need be", () => {
    const [w, h] = [360, 740];
    const off: string[] = [];
    for (const a of PAGE_ACTS) {
      const p = planOuting(
        a,
        ctx(empty(w, h), { asked: true, home: { x: 320, y: 740, scale: 0.5 } })
      )!;
      const stop = stopOf(p);
      const boxes = shapeFor(stop.reel, stop.rounds).boxes;
      const all = whole(boxes);
      const [l, r] = [stop.at.x + all.left * stop.at.scale, stop.at.x + all.right * stop.at.scale];
      if (l < 0 || r > w || (p.prop && (p.prop.rect.left < 0 || p.prop.rect.right > w)))
        off.push(`${a.code} ${Math.round(l)} ${Math.round(r)}`);
    }
    expect(off).toEqual([]);
  });

  it("can hang from the header", () => {
    const view = { ...desktop(), parts: desktop().parts.filter((p) => p.kind === "header") };
    const on = PAGE_ACTS.filter((a) => planOuting(a, ctx(view))?.part?.kind === "header");
    expect(on.length).toBeGreaterThan(8);
    expect(on.every((a) => a.use === "under")).toBe(true);
  });

  it("gives up looking when it's out of time", () => {
    expect(planOuting(act("b023"), ctx(desktop()))).not.toBeNull();
    expect(planOuting(act("b023"), ctx(desktop(), { late: () => true }))).toBeNull();
  });

  it("is one picture and no travels with motion reduced", () => {
    const planned = planOuting(act("b001"), ctx(desktop(), { asked: true, still: true }))!;
    const frames = film(planned);
    expect(new Set(frames.flatMap((f) => f.pictures.map((p) => `${p.code}.${p.slot}`)))).toEqual(
      new Set([`b001.${act("b001").still}`])
    );
    expect(planned.sheets).toEqual(["b001"]);
  });

  it("puts up a part of its own only for who asked, and one that isn't on the page", () => {
    expect(planOuting(act("b007"), ctx(empty()))).toBeNull();
    const asked = planOuting(act("b007"), ctx(empty(), { asked: true }))!;
    expect(asked.prop?.look).toBe("slider");
    const real = planOuting(act("b007"), ctx(desktop(), { asked: true }))!;
    expect(real.prop).toBeUndefined();
    expect(real.part?.kind).toBe("slider");
  });

  it("brings a narrow card along for who's behind one, where there's nothing else", () => {
    for (const code of ["b128", "b150", "b158"] as const) {
      const planned = planOuting(act(code), ctx(empty()))!;
      expect(planned.part, code).toBeNull();
      expect(planned.prop?.look, code).toBe("card");
      const full = { ...empty(), taken: [rect(0, 0, 1280, 800)] };
      expect(planOuting(act(code), ctx(full)), code).toBeNull();
      expect(planOuting(act(code), ctx(full, { asked: true }))?.prop, code).toBeDefined();
      const dialog = { ...empty(), parts: [part("dialog", rect(400, 200, 400, 300))] };
      expect(planOuting(act(code), ctx(dialog)), code).toBeNull();
    }
  });

  it("never puts a card of somebody else's on top of him", () => {
    const him = rect(1172, 672, 77, 128);
    const words = [rect(0, 0, 1172, 800), rect(1172, 0, 108, 672), rect(1249, 672, 31, 128)];
    const page = { ...empty(), taken: words };
    for (const a of PAGE_ACTS.filter((a) => !amrIn(a) && a.use !== "air").slice(0, 60)) {
      const planned = planOuting(a, ctx(page, { asked: true, avoid: [him] }));
      if (!planned?.prop) continue;
      const { prop } = planned;
      const over =
        Math.max(0, Math.min(prop.rect.right, him.right) - Math.max(prop.rect.left, him.left)) *
        Math.max(0, Math.min(prop.rect.bottom, him.bottom) - Math.max(prop.rect.top, him.top));
      expect(over / (77 * 128), a.code).toBeLessThan(0.1);
    }
    expect(planOuting(act("b150"), ctx(page, { avoid: [him] }))).toBeNull();
  });

  it("stops looking for a perch in time for who asked for a flight", () => {
    const planned = planOuting(act("b045"), ctx(desktop(), { asked: true, late: () => true }))!;
    expect(planned.prop).toBeDefined();
    expect(planned.sheets).toContain("b045");
  });

  it("keeps off his corner's doorstep, and off the cursor", () => {
    const near = { ...desktop(), parts: [part("card", rect(1020, 760, 250, 40))] };
    expect(planOuting(act("b001"), ctx(near))).toBeNull();
    const cursor = rect(320, 320, 900, 100);
    for (const code of ["b023", "b001"]) {
      const p = planOuting(act(code), ctx(desktop(), { avoid: [cursor] }));
      if (p) expect(stopOf(p).at.y).not.toBe(420);
    }
  });
});

describe("what plays now", () => {
  const now = (more: Partial<Asking> = {}): Asking => ({
    view: desktop(),
    hour: 15,
    recent: [],
    seen: new Set(),
    met: [],
    ...more,
  });

  it("is about what happened, or passes the time", () => {
    for (const a of chosen(now({ on: "delete" }), dice()))
      expect(a.on.includes("delete")).toBe(true);
    const idle = chosen(now(), dice());
    expect(idle.length).toBeGreaterThan(100);
    expect(idle.every((a) => weightOf(a, now()) > 0)).toBe(true);
  });

  it("sends nobody out who is on home's stage already", () => {
    const list = chosen(now({ here: ["duck", "cat"] }), dice());
    expect(list.length).toBeGreaterThan(50);
    expect(list.some((a) => a.who.includes("duck") || a.who.includes("cat"))).toBe(false);
  });

  it("never repeats the last ones, and keeps the night's scenes for the night", () => {
    const [first] = chosen(now(), dice());
    expect(chosen(now({ recent: [outingKey(first)] }), dice())).not.toContain(first);
    const night = PAGE_ACTS.find(
      (a) => a.on.includes("night") && !a.on.some((o) => /idle|long/.test(o))
    );
    if (night) {
      expect(weightOf(night, now({ hour: 15 }))).toBe(0);
      expect(weightOf(night, now({ hour: 23 }))).toBeGreaterThan(0);
    }
  });

  it("asks only for parts the page has", () => {
    const bare = now({ view: { ...empty(), parts: [part("card", rect(300, 400, 400, 200))] } });
    expect(chosen(bare, dice()).map((a) => a.code)).not.toContain("b007");
  });
});
