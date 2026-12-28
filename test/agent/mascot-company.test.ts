/**
 * Amr's friends: who's in the company, what their sheets and their timing say, how one of
 * them walks and answers a hand, how a visit goes from the first step in to the last one
 * out, who comes when, and the door they come in by.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beats, beatsMs, slotAt } from "@/components/agent/mascot/engine/album-script";
import { createActor, timing, walkMs } from "@/components/agent/mascot/engine/company/actor";
import {
  acquaintances,
  candidates,
  chooseAct,
  visitKey,
  type Now,
} from "@/components/agent/mascot/engine/company/choose";
import {
  GAP_MS,
  __resetCompanyForTests,
  callCompany,
  companyNeeded,
  companyReady,
  companyWelcome,
  mayDropIn,
  mountCompany,
  noteVisit,
  onCompanyNeeded,
} from "@/components/agent/mascot/engine/company/gate";
import {
  mountPuppetHost,
  puppetTaken,
  takePuppet,
} from "@/components/agent/mascot/engine/company/puppet";
import {
  ACTS,
  CROWDS,
  DUOS,
  FRIENDS,
  FRIEND_IDS,
  PAIRS,
  ROPE,
  TREAT,
  friendOf,
  type Act,
} from "@/components/agent/mascot/engine/company/scripts";
import { STAGE_SHEETS } from "@/components/agent/mascot/engine/company/stage-sheets";
import {
  FADE_MS,
  STAY_MS,
  createVisit,
  packsFor,
  placeAct,
  sheetsFor,
  standsOf,
  stillSlot,
  widthOf,
  type Room,
  type VisitFrame,
  type VisitPlan,
} from "@/components/agent/mascot/engine/company/visit";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/notify/prefs";
import { useMascotStore } from "@/lib/agent/mascot/store";

const spec = JSON.parse(
  readFileSync(join(process.cwd(), "docs/mascot/album-sheets.json"), "utf8")
) as { sheets: Array<{ pack: string; title: string; kind: string; who: string[] }> };
const sheetOf = (code: string) => spec.sheets.find((s) => s.pack === code)!;

/** A laptop, him parked right: 106 units of screen past his feet, a page's worth before them. */
const RIGHT: Room = { left: 1700, right: 106 };
const LEFT: Room = { left: 109, right: 1700 };
/** The narrowest phone: 320 px at half a px a unit. */
const PHONE: Room = { left: 530, right: 110 };

const ALL_ACTS = Array.from(ACTS);

describe("the album's timing", () => {
  it("reads a line of beats the way it's written", () => {
    expect(beats("1:500 2-4:100")).toEqual([
      [1, 500],
      [2, 100],
      [3, 100],
      [4, 100],
    ]);
    expect(beats("[7-8:50]x2 3-1:10").map(([slot]) => slot)).toEqual([7, 8, 7, 8, 3, 2, 1]);
    for (const bad of ["9:100", "[1:10", "1:10]", "1-2", ""]) expect(() => beats(bad)).toThrow();
  });

  it("knows the picture at a moment, once through or round and round", () => {
    const line = beats("1:100 2:50");
    expect(beatsMs(line)).toBe(150);
    expect([0, 99, 100, 149, 400].map((ms) => slotAt(line, ms))).toEqual([1, 1, 2, 2, 2]);
    expect(slotAt(line, 260, true)).toBe(2);
  });
});

describe("the company", () => {
  it("is the book's 29 colleagues, each with three sheets of its own", () => {
    expect(FRIEND_IDS).toHaveLength(29);
    for (const id of FRIEND_IDS) {
      const { walk, alive, you } = friendOf(id);
      for (const [kind, code] of [
        ["walk", walk[0]],
        ["alive", alive[0]],
        ["you", you[0]],
      ] as const) {
        expect(sheetOf(code), code).toMatchObject({ kind, who: [id] });
        expect(STAGE_SHEETS[code].x, code).toHaveProperty(id);
      }
      expect(STAGE_SHEETS[you[0]], you[0]).toHaveProperty("grab");
      for (const line of [walk[1], alive[1], ...you.slice(1)])
        expect(() => timing(line)).not.toThrow();
    }
  });

  it("plays every stage sheet there is, under its own title and with its own cast", () => {
    const own = FRIEND_IDS.flatMap((id) => {
      const { walk, alive, you } = friendOf(id);
      return [walk[0], alive[0], you[0]];
    });
    expect([...own, ...ALL_ACTS.map(([code]) => code)].sort()).toEqual(
      Object.keys(STAGE_SHEETS).sort()
    );
    for (const [code, act] of ALL_ACTS) {
      const sheet = sheetOf(code);
      expect(act.title, code).toBe(sheet.title);
      const { amr, cast } = standsOf(act);
      const who = [...(amr ? ["amr"] : []), ...cast.map(([id]) => id)];
      expect(who.sort(), code).toEqual(sheet.who.map((w) => w.toLowerCase()).sort());
    }
  });

  it("has two scenes with each friend or more, and everybody in a scene stands on its sheet", () => {
    for (const id of FRIEND_IDS) expect(DUOS[id].length, id).toBeGreaterThanOrEqual(2);
    expect(PAIRS).toHaveLength(14);
    for (const [code, act] of ALL_ACTS) {
      const w = widthOf(code);
      const { amr, cast } = standsOf(act);
      for (const [who, [from, to, size = 1]] of [["amr", amr ?? [0, 0]] as const, ...cast]) {
        for (const x of [from ?? 0, to]) {
          expect(x, `${code} ${who}`).toBeGreaterThanOrEqual(0);
          expect(x, `${code} ${who}`).toBeLessThanOrEqual(w);
        }
        expect(size, `${code} ${who}`).toBeGreaterThan(0.7);
        expect(size, `${code} ${who}`).toBeLessThan(1.7);
      }
      for (const [slot] of [...timing(act.line), ...timing(act.loop ?? "1:1")]) {
        expect(slot).toBeGreaterThanOrEqual(1);
      }
    }
    expect(ROPE.ends).toHaveLength(4);
    expect(TREAT.at[0]).toBeLessThan(widthOf(TREAT.sheet));
  });
});

describe("a friend on its feet", () => {
  const still = () => 0.5;

  it("walks where it's sent, turned round when that's to the left, and stops there", () => {
    const cat = createActor("cat", still);
    expect(cat.frame(0)).toBeNull();
    cat.put(150);
    cat.walk(-60, 0);
    let last = 150;
    let t = 0;
    for (; cat.mode() === "walking" && t < 10_000; t += 16) {
      const p = cat.frame(t)!;
      if (cat.mode() !== "walking") break;
      expect(p.sheet).toBe("a031");
      expect(p.flip).toBe(true);
      expect(cat.x()).toBeLessThanOrEqual(last);
      last = cat.x();
    }
    expect(cat.x()).toBe(-60);
    expect(cat.mode()).toBe("standing");
    // As long as it said it would take, give or take a frame of its walk.
    expect(Math.abs(t - walkMs("cat", 210))).toBeLessThan(150);
    cat.walk(100, t);
    expect(cat.frame(t + 16)!.flip).toBe(false);
  });

  it("waits with the turtle's shoe: no sliding while a foot is down", () => {
    const turtle = createActor("turtle", still);
    turtle.put(0);
    turtle.walk(500, 0);
    let since = 0;
    let furthest = 0;
    for (let t = 0; t < 3000; t += 10) {
      const p = turtle.frame(t)!;
      if (p.slot !== 3) since = turtle.x();
      else furthest = Math.max(furthest, turtle.x() - since);
    }
    expect(turtle.x()).toBeGreaterThan(20);
    expect(furthest).toBeLessThan(6);
  });

  it("breathes, blinks and does something of its own while it stands", () => {
    const duck = createActor("duck", still);
    duck.stand(0);
    const slots = new Set<number>();
    for (let t = 0; t < 30_000; t += 30) {
      const p = duck.frame(t)!;
      expect(p.sheet).toBe("a043");
      slots.add(p.slot);
    }
    expect(Array.from(slots).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("looks up at a cursor, takes a tap, and hangs from the hand that lifts it", () => {
    const fox = createActor("fox", still);
    fox.stand(0);
    fox.near(true, 100);
    expect(fox.frame(100)).toMatchObject({ sheet: "a076", slot: 1 });
    expect(fox.frame(2000)).toMatchObject({ sheet: "a076", slot: 2 });
    expect(fox.tap(2000)).toBe(true);
    expect(fox.frame(2100)!.slot).toBe(3);
    fox.near(false, 2200);
    fox.frame(5000);
    expect(fox.mode()).toBe("standing");

    expect(fox.lift(6000)).toBe(true);
    fox.carry(40, 300);
    const up = fox.frame(6100)!;
    expect(up).toMatchObject({ x: 40, y: 300, front: true, at: STAGE_SHEETS.a076.grab });
    fox.drop(6200);
    let t = 6200;
    for (; fox.mode() === "falling" && t < 8000; t += 16) fox.frame(t);
    expect(fox.frame(t)).toMatchObject({ y: 0, slot: 7, front: false });
    // It fell from where it hung: straight down, its feet under the hand.
    expect(Math.abs(fox.x() - 40)).toBeLessThan(40);
    fox.frame(t + 3000);
    expect(fox.mode()).toBe("standing");
  });

  it("can't be tapped or lifted when it isn't there", () => {
    const owl = createActor("owl", still);
    expect(owl.tap(0)).toBe(false);
    expect(owl.lift(0)).toBe(false);
  });
});

describe("where a scene goes", () => {
  it("fits every scene beside him on a phone and a laptop, on both sides", () => {
    for (const [code, act] of ALL_ACTS) {
      for (const [room, side] of [
        [RIGHT, "right"],
        [LEFT, "left"],
        [PHONE, "right"],
        [{ left: PHONE.right, right: PHONE.left }, "left"],
      ] as const) {
        const placed = placeAct(act, room, side);
        expect(placed, `${code} ${side}`).not.toBeNull();
        expect(placed!.from, code).toBeGreaterThanOrEqual(-room.left - 0.5);
        expect(placed!.from + widthOf(code), code).toBeLessThanOrEqual(room.right + 0.5);
        const { amr } = standsOf(act);
        if (amr) expect(placed!.shift, code).toBeCloseTo(placed!.from + amr[0]!, 5);
        else expect(placed!.shift, code).toBe(0);
      }
    }
  });

  it("only moves him when the screen's edge is in the way", () => {
    // The Octopus on his left, where the page is; then on his right, where the edge is.
    expect(placeAct(DUOS.octopus[0], RIGHT, "right")!.shift).toBe(0);
    expect(placeAct(DUOS.octopus[1], RIGHT, "right")!.shift).toBeLessThan(0);
    expect(placeAct(DUOS.octopus[0], LEFT, "left")!.shift).toBeGreaterThan(0);
    expect(placeAct(CROWDS.reach, { left: 100, right: 100 }, "right")).toBeNull();
  });
});

/** Play a visit against a clock of its own. */
function stage(plan: Partial<VisitPlan> & { act: Act }, opts: { showing?: () => boolean } = {}) {
  const wave = vi.fn();
  let taken = false;
  const visit = createVisit(
    { room: RIGHT, side: "right", stay: 3000, ...plan },
    { ready: () => true, showing: opts.showing ?? (() => taken), wave },
    0,
    () => 0.5
  )!;
  let now = 0;
  const seen: Array<{ t: number; phase: string; frame: VisitFrame }> = [];
  const run = (ms: number, until?: () => boolean) => {
    const end = now + ms;
    while (now < end) {
      const frame = visit.frame(now);
      seen.push({ t: now, phase: visit.phase(), frame });
      taken = frame.amr !== null;
      if (frame.done || until?.()) return;
      now += 16;
    }
  };
  return {
    visit,
    run,
    seen,
    wave,
    at: () => now,
    until: (p: string) => run(60_000, () => visit.phase() === p),
  };
}

describe("a visit", () => {
  it("goes in, has its moment, stays and goes, and he waves", () => {
    const s = stage({ act: DUOS.octopus[0] });
    s.run(60_000);
    const phases = s.seen.map((f) => f.phase).filter((p, i, all) => p !== all[i - 1]);
    expect(phases).toEqual(["enter", "meet", "act", "stay", "leave", "home", "done"]);
    expect(s.wave).toHaveBeenCalledTimes(1);
    expect(s.seen[s.seen.length - 1].frame).toMatchObject({ pictures: [], amr: null, done: true });
  });

  it.each(ALL_ACTS)("%s plays to its end on both sides of the screen", (_code, act) => {
    for (const [room, side] of [
      [RIGHT, "right"],
      [LEFT, "left"],
    ] as const) {
      const s = stage({ act, room, side });
      if (act.loop) {
        s.until("act");
        s.run(5000);
        s.visit.leave(s.at(), "walk");
      }
      s.run(90_000);
      const last = s.seen[s.seen.length - 1];
      expect(last.frame.done, `${act.code} ${side}`).toBe(true);
      // He ends where he began: the last thing the visit has him do brings him home.
      const his = s.seen.filter((f) => f.frame.amr);
      // Give or take a lean, which his sprite eases out of.
      if (his.length) expect(Math.abs(his[his.length - 1].frame.amr!.x)).toBeLessThan(10);
    }
  });

  it("never leaves a hole where he or a friend stood: somebody's picture is always up", () => {
    const s = stage({ act: DUOS.duck[1] });
    s.run(60_000);
    for (const { t, phase, frame } of s.seen) {
      if (frame.amr?.hidden) {
        const act = frame.pictures.find((p) => p.key === "act");
        expect(act?.opacity, `${phase} ${t}`).toBe(1);
      }
      if (phase === "stay" || (phase === "act" && t > 0))
        expect(
          frame.pictures.some((p) => p.opacity === 1),
          `${phase} ${t}`
        ).toBe(true);
    }
  });

  it("has him walk in from the edge to make room, never a jump", () => {
    const s = stage({ act: DUOS.octopus[1] });
    s.run(60_000);
    let x = 0;
    for (const { frame } of s.seen) {
      const next = frame.amr?.x ?? 0;
      if (!frame.amr?.hidden) expect(Math.abs(next - x)).toBeLessThan(8);
      x = next;
    }
    expect(Math.min(...s.seen.map((f) => f.frame.amr?.x ?? 0))).toBeLessThan(-20);
  });

  it("shakes a small stranger's hand before anything else", () => {
    const s = stage({ act: DUOS.duck[0], meeting: true });
    s.until("act");
    const hands = s.seen.filter((f) => f.frame.amr?.f.startsWith("a222"));
    expect(hands.length).toBeGreaterThan(10);
    const old = stage({ act: DUOS.duck[0] });
    old.until("act");
    expect(old.seen.some((f) => f.frame.amr?.f.startsWith("a222"))).toBe(false);
  });

  it("is over when something real has him: they hurry off and he's let go of", () => {
    let real = false;
    const s = stage({ act: DUOS.fox[1] }, { showing: () => !real });
    s.until("act");
    s.run(1500);
    real = true;
    s.run(100);
    expect(s.visit.phase()).toBe("leave");
    expect(s.seen[s.seen.length - 1].frame.amr).toBeNull();
    s.run(20_000);
    expect(s.visit.phase()).toBe("done");
    expect(s.wave).not.toHaveBeenCalled();
  });

  it("waits a while for him, not for ever", () => {
    const s = stage({ act: DUOS.owl[0] }, { showing: () => false });
    s.run(60_000);
    expect(s.seen.some((f) => f.phase === "act")).toBe(false);
    expect(s.visit.phase()).toBe("done");
  });

  it("lets him finish what he's doing before he makes room", () => {
    let busy = true;
    const s = stage({ act: DUOS.octopus[1] }, { showing: () => !busy });
    s.run(1500);
    expect(s.visit.phase()).toBe("enter");
    expect(s.seen.every((f) => !f.frame.pictures.length && f.frame.amr?.x === 0)).toBe(true);
    busy = false;
    s.until("stay");
    expect(s.visit.phase()).toBe("stay");
    // And it's off when he never gets round to it.
    const never = stage({ act: DUOS.octopus[1] }, { showing: () => false });
    never.run(20_000);
    expect(never.visit.phase()).toBe("done");
    expect(never.seen.every((f) => !f.frame.pictures.length)).toBe(true);
  });

  it("doesn't leave a crowd standing about behind him", () => {
    const s = stage({ act: CROWDS.busy, sudden: true, stay: 14_000 });
    s.run(60_000);
    const stay = s.seen.filter((f) => f.phase === "stay");
    expect(stay[stay.length - 1].t - stay[0].t).toBeLessThan(STAY_MS.short + 100);
    expect(s.seen[s.seen.length - 1].frame.done).toBe(true);
  });

  it("naps on till he's woken, or for as long as it was asked for", () => {
    const night = stage({ act: CROWDS.nap, sudden: true, stay: undefined });
    night.run(60_000);
    expect(night.visit.phase()).toBe("act");
    const asked = stage({ act: CROWDS.nap, sudden: true, stay: 14_000 });
    asked.run(60_000);
    expect(asked.seen[asked.seen.length - 1].frame.done).toBe(true);
    const nap = asked.seen.filter((f) => f.phase === "act");
    expect(nap[nap.length - 1].t - nap[0].t).toBeGreaterThan(14_000);
  });

  it("clears at once when it's told to", () => {
    const s = stage({ act: CROWDS.photo });
    s.until("act");
    s.visit.leave(s.at(), "now");
    expect(s.visit.frame(s.at())).toEqual({ pictures: [], amr: null, done: true });
  });

  it("goes on for as long as somebody's in the visitor's hand", () => {
    const s = stage({ act: DUOS.beaver[0], stay: 500 });
    s.until("stay");
    s.run(200);
    const beaver = s.visit.actor("beaver")!;
    beaver.lift(s.at());
    s.visit.touched("beaver", "lift", s.at());
    s.run(9000);
    expect(s.visit.phase()).toBe("stay");
    beaver.carry(-400, 320);
    beaver.drop(s.at());
    s.visit.touched("beaver", "drop", s.at());
    // Dropped from up there, it makes him laugh.
    s.run(300);
    expect(s.seen[s.seen.length - 1].frame.amr?.f).toMatch(/^a220/);
    s.run(30_000);
    expect(s.visit.phase()).toBe("done");
  });

  it("holds one picture of the moment when motion is reduced", () => {
    const s = stage({ act: DUOS.cat[1], still: true });
    s.run(20_000);
    const slots = new Set(
      s.seen.flatMap((f) => f.frame.pictures.map((p) => `${p.sheet}.${p.slot}`))
    );
    expect(Array.from(slots)).toEqual([`a038.${stillSlot(DUOS.cat[1])}`]);
    expect(sheetsFor({ act: DUOS.cat[1], still: true })).toEqual(["a038"]);
    expect(packsFor({ act: DUOS.cat[1], still: true, room: RIGHT, side: "right" })).toEqual([]);
  });

  it("puts its one picture away when it has to be quick: nobody walks off either", () => {
    for (const how of ["hurry", "walk"] as const) {
      const s = stage({ act: DUOS.octopus[1], still: true });
      s.run(1000);
      s.visit.leave(s.at(), how);
      s.run(3000);
      const sheets = new Set(s.seen.flatMap((f) => f.frame.pictures.map((p) => p.sheet)));
      expect(Array.from(sheets)).toEqual([DUOS.octopus[1].code]);
      expect(s.visit.phase()).toBe("done");
    }
  });

  it("puts its one picture away when something real has him", () => {
    let busy = false;
    const s = stage({ act: DUOS.cat[1], still: true }, { showing: () => !busy });
    s.run(1000);
    expect(s.visit.phase()).toBe("act");
    busy = true;
    s.run(1000);
    expect(s.visit.phase()).toBe("done");
    expect(s.seen[s.seen.length - 1].frame.pictures).toEqual([]);
  });

  it("asks for everything it will show before anybody sets off, and for no show he won't put on", () => {
    // What only some visits have him do: down on a knee, clapping along, shaking a hand.
    const sometimes = ["a219", "a221", "a222"];
    for (const [code, act] of ALL_ACTS) {
      for (const [room, side] of [
        [RIGHT, "right"],
        [LEFT, "left"],
      ] as const) {
        for (const meeting of [true, false]) {
          const plan: VisitPlan = { act, room, side, meeting, stay: 1000 };
          const sheets = new Set<string>(sheetsFor(plan));
          const packs = new Set<string>(packsFor(plan));
          const s = stage(plan);
          s.run(120_000, () => s.visit.phase() === "done");
          const [shown, drawn] = [new Set<string>(), new Set<string>()];
          for (const { frame } of s.seen) {
            for (const p of frame.pictures) drawn.add(p.sheet);
            if (frame.amr && !frame.amr.hidden) shown.add(frame.amr.f.split(".")[0]);
          }
          expect(
            Array.from(drawn).filter((p) => !sheets.has(p)),
            `${code} ${side}`
          ).toEqual([]);
          const missing = Array.from(shown).filter((p) => !packs.has(p));
          expect(missing, `${code} ${side}`).toEqual([]);
          const unseen = sometimes.filter((p) => packs.has(p) && !shown.has(p));
          expect(unseen, `${code} ${side} ${meeting}`).toEqual([]);
        }
      }
    }
  });

  it("has him go down to a small friend he knows, when it stands on the side he faces", () => {
    const kneels = (plan: Partial<VisitPlan> & { act: Act }) => {
      const s = stage(plan);
      s.run(90_000);
      return s.seen.filter((f) => f.frame.amr?.f.startsWith("a219"));
    };
    const down = kneels({ act: DUOS.mouse[0] });
    expect(down.length).toBeGreaterThan(50);
    expect(new Set(down.map((f) => f.phase))).toEqual(new Set(["stay"]));
    // Not at a first meeting (he shakes its hand), nor with his back to it, nor for a tall one.
    expect(kneels({ act: DUOS.mouse[0], meeting: true })).toEqual([]);
    expect(kneels({ act: DUOS.mouse[1] })).toEqual([]);
    expect(kneels({ act: DUOS.octopus[0] })).toEqual([]);
  });

  it("turns somebody round who's still on the way in when it has to be quick", () => {
    const s = stage({ act: DUOS.octopus[0] });
    s.run(20_000, () => s.visit.actor("octopus")!.mode() === "walking");
    s.run(600);
    const octopus = s.visit.actor("octopus")!;
    const before = octopus.x();
    s.visit.leave(s.at(), "hurry");
    s.run(200);
    expect(octopus.x()).toBeGreaterThan(before);
    s.run(4000);
    expect(s.visit.phase()).toBe("done");
  });

  it("has a friend that was played with before its scene walk back to its place in it", () => {
    let busy = true;
    const s = stage({ act: DUOS.octopus[0] }, { showing: () => !busy });
    s.until("meet");
    const octopus = s.visit.actor("octopus")!;
    const mark = octopus.x();
    octopus.lift(s.at());
    octopus.carry(mark - 300, 200);
    busy = false;
    // In the hand it's nobody's scene.
    s.run(3000);
    expect(s.visit.phase()).toBe("meet");
    octopus.drop(s.at());
    s.until("act");
    const xs = s.seen
      .filter((f) => f.phase !== "act")
      .flatMap((f) => f.frame.pictures.filter((p) => p.key === "octopus"))
      .slice(-20)
      .map((p) => p.x);
    expect(Math.abs(xs[xs.length - 1] - mark)).toBeLessThanOrEqual(1);
    for (let i = 1; i < xs.length; i++) expect(Math.abs(xs[i] - xs[i - 1])).toBeLessThan(12);
  });

  it("keeps its fades and its stays short", () => {
    expect(FADE_MS).toBeLessThanOrEqual(200);
    expect(STAY_MS.min + STAY_MS.more).toBeLessThanOrEqual(25_000);
  });
});

describe("who comes", () => {
  const now = (over: Partial<Now> = {}): Now => ({
    path: "/",
    evening: false,
    met: [],
    recent: [],
    room: RIGHT,
    side: "right",
    ...over,
  });

  it("starts with strangers and their own first scenes, never a pair or a crowd of them", () => {
    const list = candidates(now());
    const firsts = new Set(FRIEND_IDS.map((id) => DUOS[id][0].code));
    expect(list.every((c) => firsts.has(c.act.code))).toBe(true);
    expect(list.length).toBeGreaterThan(20);
  });

  it("likes a scene on the page it was made for", () => {
    const on = candidates(now({ path: "/retro-board", met: ["turtle"] }));
    const turtle = on.find((c) => c.act.code === "a083")!;
    expect(turtle.weight).toBe(Math.max(...on.map((c) => c.weight)));
  });

  it("never repeats what has just been on, and keeps the night's scenes for the night", () => {
    const met = [...FRIEND_IDS];
    const codes = (n: Now) => candidates(n).map((c) => c.act.code);
    expect(codes(now({ met, recent: [visitKey(DUOS.cat[0])] }))).not.toContain("a037");
    expect(codes(now({ met }))).not.toContain("a039");
    expect(codes(now({ met, evening: true }))).toContain("a039");
  });

  it("brings pairs and crowds once the visitor knows everyone in them", () => {
    expect(acquaintances(PAIRS[0], ["cat"])).toBe(false);
    expect(acquaintances(PAIRS[0], ["cat", "zombie"])).toBe(true);
    const codes = candidates(now({ met: ["cat", "zombie"] })).map((c) => c.act.code);
    expect(codes).toContain("a041");
    expect(codes).not.toContain("a052");
    // These have moments of their own.
    const all = candidates(now({ met: [...FRIEND_IDS] })).map((c) => c.act.code);
    for (const crowd of [CROWDS.nap, CROWDS.busy, CROWDS.photo, CROWDS.bow])
      expect(all).not.toContain(crowd.code);
  });

  it("lets nobody in who is on home's stage already", () => {
    const all = candidates(now({ met: [...FRIEND_IDS], here: ["duck", "cat"] }));
    expect(all.length).toBeGreaterThan(20);
    for (const { act } of all)
      for (const [id] of standsOf(act).cast) expect(["duck", "cat"]).not.toContain(id);
  });

  it("always finds somebody, whatever the dice say", () => {
    for (const roll of [0, 0.3, 0.7, 0.999999]) expect(chooseAct(now(), () => roll)).not.toBeNull();
    expect(chooseAct(now({ room: { left: 20, right: 20 } }))).toBeNull();
  });
});

describe("his strings", () => {
  it("tell his sprite when they're taken and let go of: with motion reduced it has no tick", () => {
    const changed = vi.fn();
    const unmount = mountPuppetHost({ ready: () => true, showing: () => true, changed });
    const release = takePuppet(() => ({ f: "a001.1", x: 0, hidden: true }));
    expect(puppetTaken()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    release();
    release();
    expect(puppetTaken()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    unmount();
  });
});

describe("the door", () => {
  const prefs = { ...DEFAULT_NOTIFICATION_PREFS };
  const noon = new Date(2026, 11, 28, 12);
  const free = (over: Partial<Parameters<typeof mayDropIn>[0]> = {}, at = noon) =>
    mayDropIn({ reducedMotion: false, ...over }, at, prefs);

  beforeEach(() => {
    __resetCompanyForTests();
    useMascotStore.getState().reset();
    useMascotStore.getState().setReady(true);
  });
  afterEach(() => {
    __resetCompanyForTests();
    useMascotStore.getState().reset();
  });

  it("lets a friend drop in only when it's a good time", () => {
    expect(free()).toBe(true);
    expect(free({ reducedMotion: true })).toBe(false);
    expect(mayDropIn({ reducedMotion: false }, noon, { ...prefs, celebrationLevel: "quiet" })).toBe(
      false
    );
    expect(
      mayDropIn({ reducedMotion: false }, noon, { ...prefs, focusUntil: noon.getTime() + 60_000 })
    ).toBe(false);
    const m = useMascotStore.getState();
    m.setPlacement({ side: "right", edge: "top" }, 0);
    expect(free()).toBe(false);
    m.setPlacement({ side: "right", edge: "bottom" }, 48);
    expect(free()).toBe(false);
    m.setPlacement({ side: "right", edge: "bottom" }, 0);
    m.setPanel("float");
    expect(free()).toBe(false);
    m.setPanel(null);
    m.setHold("scene:quiet", true);
    expect(free()).toBe(false);
  });

  it("is no welcome, and nothing is fetched for it, on a line that counts its bytes", () => {
    const line = (connection: object | undefined) =>
      Object.defineProperty(navigator, "connection", { value: connection, configurable: true });
    const welcome = () => companyWelcome(false, noon, prefs);
    try {
      expect(welcome()).toBe(true);
      for (const slow of [{ saveData: true }, { effectiveType: "3g" }]) {
        line(slow);
        expect(welcome()).toBe(false);
        expect(free()).toBe(false);
      }
      line({ effectiveType: "4g" });
      expect(welcome()).toBe(true);
      expect(companyWelcome(true, noon, prefs)).toBe(false);
      expect(companyWelcome(false, noon, { ...prefs, celebrationLevel: "quiet" })).toBe(false);
    } finally {
      Reflect.deleteProperty(navigator, "connection");
    }
  });

  it("fetches what was wanted ready before its code was here", () => {
    expect(companyReady("busy")).toBe(false);
    expect(companyReady("busy")).toBe(false);
    const ready = vi.fn(() => false);
    mountCompany({ call: () => true, onStage: () => null, ready });
    expect(ready.mock.calls).toEqual([["busy"]]);
  });

  it("keeps two visits apart", () => {
    noteVisit(noon.getTime());
    expect(free()).toBe(false);
    expect(free({ gap: 0 })).toBe(true);
    expect(free({}, new Date(noon.getTime() + GAP_MS))).toBe(true);
  });

  it("sends for the company the first time, and hands it the call it was sent for", () => {
    const wanted = vi.fn();
    const off = onCompanyNeeded(wanted);
    expect(companyNeeded()).toBe(false);
    expect(callCompany({ scene: "a050", asked: true })).toBe(true);
    expect(wanted).toHaveBeenCalledTimes(1);
    expect(companyNeeded()).toBe(true);
    const call = vi.fn(() => true);
    const unmount = mountCompany({ call, onStage: () => "visit", ready: () => true });
    expect(call).toHaveBeenCalledWith({ scene: "a050", asked: true });
    expect(free()).toBe(false); // somebody's there
    expect(callCompany()).toBe(true);
    expect(companyReady("nap")).toBe(true);
    unmount();
    expect(companyReady("nap")).toBe(false);
    off();
  });

  it("lets an old call go", () => {
    vi.useFakeTimers({ now: 0 });
    callCompany({});
    vi.setSystemTime(60_000);
    const call = vi.fn(() => true);
    mountCompany({ call, onStage: () => null, ready: () => false });
    expect(call).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

it("knows its friends by the names the book gives them", () => {
  const names = FRIEND_IDS.map((id) => FRIENDS[id].name);
  expect(new Set(names).size).toBe(names.length);
  expect(names).toContain("Zombie Backlog");
});
