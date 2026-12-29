import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  FIRST,
  OPENINGS,
  castNames,
  isEvening,
  openingOf,
  type PlaceId,
} from "@/components/home/opening/openings";
import { FILM_SHEETS, type FilmId } from "@/components/home/opening/film-sheets";
import { filmOf } from "@/components/home/opening/films";
import { pickOpening } from "@/components/home/opening/pick";
import {
  ENTRANCES,
  amrIn,
  createPlay,
  entrancesFor,
  ofScene,
  ofSet,
  packsOf,
  sheetsOf,
  type Entrance,
  type Play,
  type PlayFrame,
  type PlayPhase,
  type PlayPlan,
} from "@/components/home/opening/play";
import { STAGE, castOf, sceneOf } from "@/components/home/opening/scenes";
import { friendOf, type FriendId } from "@/components/agent/mascot/engine/company/scripts";
import { SHARP_SHEETS } from "@/components/agent/mascot/engine/company/sharp-sheets";
import { STAGE_SHEETS } from "@/components/agent/mascot/engine/company/stage-sheets";
import { PACKS } from "@/components/agent/mascot/mascot-packs";
import { tools as TOOLS } from "@/lib/constants/tools";
import { HOME_HERO } from "@/lib/ink/drawings/scenes/home-hero";
import { OPENING_BOOT_SCRIPT, OPENING_KEY, OPENING_PLACE_ATTR } from "@/lib/theme/opening-boot";

/**
 * Home's opening (components/home/opening): which one a visit gets, how it is staged, and
 * what the head script says about it before the first paint.
 */

const NOON = new Date("2026-05-04T12:00:00");
const NIGHT = new Date("2026-05-04T21:00:00");

/** Those with a sheet drawn for the panel, a whole stage to a frame. */
const FILMS = OPENINGS.flatMap((o) => (o.code in FILM_SHEETS ? [o.code as FilmId] : []));

/** The same dice every time. */
function dice(seed: number): () => number {
  let n = seed;
  return () => {
    n = (n * 1103515245 + 12345) % 2147483648;
    return n / 2147483648;
  };
}

function memory(start: Record<string, string> = {}): Storage {
  const kept = new Map(Object.entries(start));
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
    clear: () => kept.clear(),
    key: () => null,
    length: 0,
  };
}

describe("the openings", () => {
  it("each play a scene of the book once, somewhere, and lead to a tool the site has", () => {
    const tools = new Set(TOOLS.map((t) => t.id));
    const places: PlaceId[] = ["room", "ahwa", "roof", "theatre", "workshop"];
    expect(OPENINGS.length).toBeGreaterThanOrEqual(105);
    expect(new Set(OPENINGS.map((o) => o.code)).size).toBe(OPENINGS.length);
    for (const o of OPENINGS) {
      expect(sceneOf(o).title, o.code).toBeTruthy();
      expect(places, o.code).toContain(o.place);
      expect(tools, `${o.code}: ${o.tool}`).toContain(o.tool);
    }
    for (const place of places)
      expect(OPENINGS.filter((o) => o.place === place).length, place).toBeGreaterThan(8);
  });

  it("bring every one of the 29 friends on", () => {
    const seen = new Set(OPENINGS.flatMap((o) => castOf(sceneOf(o))));
    expect(seen.size).toBe(29);
  });

  it("say who's on in words", () => {
    expect(castNames(["duck"])).toBe("Rubber Duck Analyst");
    expect(castNames(["duck", "octopus"])).toBe("Duck and Octopus");
    expect(castNames(["hippo", "ahwa"])).toBe("HiPPO and Ahwa Cup");
    expect(castNames(castOf(sceneOf(openingOf(FIRST)!)))).toMatch(/friends$/);
  });
});

describe("which one a visit gets", () => {
  it("starts a new visitor with the photo of them all", () => {
    expect(pickOpening(memory(), NOON, dice(1)).code).toBe(FIRST);
  });

  it.each([1, 7, 42])("shows every one of them before any comes round again (dice %i)", (seed) => {
    const kept = memory();
    const random = dice(seed);
    // By day only the daytime's come early, so the visits are in the evening here.
    const seen = OPENINGS.map(() => pickOpening(kept, NIGHT, random).code);
    expect(new Set(seen).size).toBe(OPENINGS.length);
  });

  it.each([6, 14, 23])(
    "shows somebody who was here before the new ones first (dice %i)",
    (seed) => {
      // As the first release kept it: no word of how many there were.
      const old = OPENINGS.map((o) => o.code).filter((c) => !(c in FILM_SHEETS) && c !== FIRST);
      const pack = { next: FIRST, place: "roof", left: old.slice(0, 60) };
      const kept = memory({ [OPENING_KEY]: JSON.stringify(pack) });
      const random = dice(seed);
      expect(pickOpening(kept, NOON, random).code).toBe(FIRST);
      const seen = FILMS.map(() => pickOpening(kept, NOON, random).code);
      // Two with the same friend or place don't follow each other, so an old one may slip in.
      expect(seen.filter((code) => code in FILM_SHEETS).length).toBeGreaterThanOrEqual(26);
      expect(new Set(seen).size).toBe(seen.length);
      // They come on top of the pack once, not on every visit.
      expect(JSON.parse(kept.getItem(OPENING_KEY)!)).toMatchObject({ of: OPENINGS.length });
      const then = FILMS.map(() => pickOpening(kept, NOON, random).code);
      expect(then.filter((code) => seen.includes(code))).toEqual([]);
    }
  );

  it("goes somewhere else with somebody else, visit after visit", () => {
    const kept = memory();
    const random = dice(5);
    let last = pickOpening(kept, NOON, random);
    // The last few of a pack have less to choose from.
    for (let i = 0; i < 50; i++) {
      const next = pickOpening(kept, NOON, random);
      expect(next.code).not.toBe(last.code);
      expect(next.place, `${last.code} then ${next.code}`).not.toBe(last.place);
      const cast = (o: typeof next): string[] => castOf(sceneOf(o));
      expect(cast(next).filter((id) => cast(last).includes(id))).toEqual([]);
      last = next;
    }
  });

  it("keeps the evening's for the evening while there are others", () => {
    const kept = memory();
    const random = dice(9);
    pickOpening(kept, NOON, random);
    for (let i = 0; i < 40; i++) expect(isEvening(pickOpening(kept, NOON, random))).toBe(false);
  });

  it("says where the next one is set, for the head script", () => {
    const kept = memory();
    pickOpening(kept, NOON, dice(3));
    const { next, place } = JSON.parse(kept.getItem(OPENING_KEY)!);
    expect(openingOf(next)?.place).toBe(place);
    expect(pickOpening(kept, NOON, dice(4)).code).toBe(next);
  });

  it("has one for a visitor whose storage is full, blocked, or holds nonsense", () => {
    expect(pickOpening(null, NOON, dice(1)).code).toBe(FIRST);
    const full = memory();
    full.setItem = () => {
      throw new Error("full");
    };
    expect(pickOpening(full, NOON, dice(1)).code).toBe(FIRST);
    for (const junk of ["{", "null", "[]", '{"next":7,"left":"x"}', '{"next":"zz","left":["zz"]}'])
      expect(pickOpening(memory({ [OPENING_KEY]: junk }), NOON, dice(1)).code, junk).toBe(FIRST);
  });
});

/** Play one through at 30 pictures a second, his corner fetching him as soon as he's free. */
function watch(plan: PlayPlan, each?: (play: Play, now: number) => void, fetch = true): number {
  const play = createPlay(plan, 0, dice(11));
  for (let now = 0; now < 60_000; now += 33) {
    const frame = play.frame(now);
    each?.(play, now);
    // Somebody or something is always on once they've started coming in.
    if (now > 2500) expect(frame.pictures.length + (frame.amr ? 1 : 0)).toBeGreaterThan(0);
    if (play.phase() === "leaving" && fetch) play.gone(now);
    if (play.phase() === "stay") return now;
  }
  throw new Error(`${plan.scene.code}/${plan.entrance} never ends`);
}

describe("how one is staged", () => {
  it("fits the drawing it stands in", () => {
    const [, , w, h] = HOME_HERO.viewBox.split(" ").map(Number);
    expect(STAGE.w / STAGE.h).toBeCloseTo(w / h, 2);
  });

  it.each(OPENINGS.map((o) => [o.code, o] as const))("%s runs to its end, on the stage", (_, o) => {
    const scene = sceneOf(o);
    const { from, to } = amrIn(scene);
    for (const x of [from, to]) {
      expect(x).toBeGreaterThan(40);
      expect(x).toBeLessThan(STAGE.w - 30);
    }
    for (const entrance of Array.from(new Set(entrancesFor(scene, o.place)))) {
      const phases = new Set<string>();
      const ms = watch({ scene, entrance }, (play) => phases.add(play.phase()));
      expect(phases).toContain("act");
      // Long enough to be a scene, short enough to be an opening.
      expect(ms, entrance).toBeGreaterThan(3000);
      expect(ms, entrance).toBeLessThan(26_000);
    }
  });

  it("has only one Amr on at any time", () => {
    for (const o of OPENINGS) {
      const scene = sceneOf(o);
      if (!scene.amr) continue;
      for (const entrance of ["walk", "there"] as const) {
        const play = createPlay({ scene, entrance }, 0, dice(2));
        let both = 0;
        for (let now = 0; now < 40_000 && play.phase() !== "leaving"; now += 10) {
          const { pictures, amr } = play.frame(now);
          // The one hands over to the other within a blink.
          both = amr && pictures.some((p) => p.key === "act") ? both + 10 : 0;
          expect(both, `${o.code}, ${entrance}, at ${now}`).toBeLessThanOrEqual(150);
        }
      }
    }
  });

  it("asks for every picture it draws before it draws it", () => {
    for (const o of OPENINGS.filter(({ code }, i) => i < 20 || code in FILM_SHEETS)) {
      const scene = sceneOf(o);
      const ways = new Set([...entrancesFor(scene, o.place), "fetched" as const]);
      for (const entrance of Array.from(ways)) {
        const plan = { scene, entrance };
        const packs = packsOf(plan);
        const sheets = sheetsOf(plan);
        const known = { packs: new Set(packs.first), sheets: new Set(sheets.first) };
        const play = createPlay(plan, 0, dice(3));
        for (let now = 0; now < 40_000 && play.phase() !== "leaving"; now += 50) {
          if (now === 1000) play.landed(now);
          const { pictures, amr } = play.frame(now);
          if (play.phase() === "after") {
            packs.then.forEach((p) => known.packs.add(p));
            sheets.then.forEach((s) => known.sheets.add(s));
          }
          for (const p of pictures) expect(known.sheets, `${o.code} ${p.sheet}`).toContain(p.sheet);
          if (amr)
            expect(Array.from(known.packs), `${o.code} ${amr.f}`).toContain(amr.f.split(".")[0]);
        }
      }
    }
  });

  const plan = (entrance: Entrance, more: Partial<PlayPlan> = {}): PlayPlan => ({
    scene: sceneOf(openingOf("a179")!),
    entrance,
    ...more,
  });

  it("lets him go wherever it has got to", () => {
    for (const at of [0, 500, 1500, 3000, 6000, 9000]) {
      const play = createPlay(plan("jog"), 0, dice(4));
      for (let now = 0; now <= at; now += 33) play.frame(now);
      play.cut(at);
      expect(play.phase()).toBe("leaving");
      expect(play.amrAt()!.x).toBeGreaterThan(0);
      expect(play.amrAt()!.x).toBeLessThan(STAGE.w);
      play.gone(at + 100);
      expect(play.phase()).toBe("stay");
      expect(play.frame(at + 3500).amr).toBeNull();
      expect(play.frame(at + 5000).pictures.length).toBeGreaterThan(0);
    }
  });

  it("leaves everybody where they are when he's asked for as they say goodbye", () => {
    for (const o of OPENINGS) {
      const scene = sceneOf(o);
      for (const entrance of ["there", "walk"] as const) {
        const play = createPlay({ scene, entrance }, 0, dice(4));
        let now = 0;
        while (play.phase() !== "after") play.frame((now += 33));
        for (let i = 0; i < 5; i++) play.frame((now += 33));
        const where = () => [play.amrAt()?.x, ...play.cast.map((id) => play.actor(id)!.x())];
        const before = where();
        play.cut(now);
        expect(play.phase()).toBe("leaving");
        expect(where(), `${o.code}, ${entrance}`).toEqual(before);
        expect(play.frame(now + 16).puffs.length, o.code).toBeLessThanOrEqual(
          scene.film?.puff?.out?.length ?? 0
        );
      }
    }
  });

  it("walks him off when nobody comes for him", () => {
    const play = createPlay(plan("there"), 0, dice(4));
    let now = 0;
    while (play.phase() !== "leaving") play.frame((now += 33));
    play.walkOff(now);
    while (play.phase() !== "stay" && now < 60_000) play.frame((now += 33));
    expect(play.phase()).toBe("stay");
    expect(play.frame(now).amr).toBeNull();
  });

  it("waits for him when he's been asked up from his corner", () => {
    const play = createPlay(plan("fetched"), 0, dice(4));
    for (let now = 0; now < 5000; now += 33) expect(play.frame(now).amr).toBeNull();
    expect(play.phase()).toBe("enter");
    play.landed(5000);
    for (let now = 5000; now < 9000; now += 33) play.frame(now);
    expect(play.phase()).toBe("act");
  });

  it("is one picture that never changes where less motion is asked for", () => {
    const play = createPlay(plan("there", { still: true }), 0, dice(4));
    const first = JSON.stringify(play.frame(0));
    for (const now of [16, 1000, 60_000]) expect(JSON.stringify(play.frame(now))).toBe(first);
    expect(play.frame(0).pictures).toHaveLength(1);
    expect(play.frame(0).amr).toBeNull();
  });

  it("is over when home is opened again in the same visit: the friend is there, he isn't", () => {
    const play = createPlay(plan("walk", { over: true }), 0, dice(4));
    expect(play.phase()).toBe("stay");
    const { pictures, amr } = play.frame(0);
    expect(amr).toBeNull();
    expect(pictures).toHaveLength(1);
  });

  it("knows every way in", () => {
    const used = new Set(OPENINGS.flatMap((o) => entrancesFor(sceneOf(o), o.place)));
    expect([...Array.from(used), "fetched"].sort()).toEqual([...ENTRANCES].sort());
  });
});

describe("the films drawn for it", () => {
  const root = process.cwd();
  const spec = JSON.parse(readFileSync(path.join(root, "docs/mascot/opening-films.json"), "utf8"));
  /** Each from its first moment to the end, `each` seeing what is drawn. */
  const run = (
    code: FilmId,
    entrance: Entrance,
    each: (frame: PlayFrame, phase: PlayPhase, now: number) => void
  ) => {
    const play = createPlay({ scene: sceneOf({ code }), entrance }, 0, dice(8));
    for (let now = 0; now < 40_000 && play.phase() !== "leaving"; now += 16) {
      if (now === 1600) play.landed(now);
      each(play.frame(now), play.phase(), now);
    }
  };

  it("are all in the list, one to a sheet, as the spec has them", () => {
    expect(FILMS).toHaveLength(30);
    expect(Object.keys(FILM_SHEETS).sort()).toEqual([...FILMS].sort());
    expect(spec.films.map((f: { id: string }) => f.id).sort()).toEqual([...FILMS].sort());
    for (const { id, title, who } of spec.films) {
      const film = filmOf(id)!;
      expect(film.title, id).toBe(title);
      expect(["amr", ...Object.keys(film.cast)].sort(), id).toEqual([...who].sort());
    }
  });

  it("have their pictures, each under a name that changes with it", () => {
    for (const code of FILMS) {
      const { src, bytes, floor } = FILM_SHEETS[code];
      const file = readFileSync(path.join(root, "public", src));
      expect(file.length, src).toBe(bytes);
      const hash = createHash("sha256").update(file).digest("hex");
      expect(src).toBe(`/mascot/amr-${code}.${hash.slice(0, 8)}.webp`);
      // One a visit, after the page: a phone's line has it before he's in.
      expect(bytes, src).toBeLessThan(450_000);
      // The canvas ends a sixth of the panel's height over its top (OVER, opening-show.tsx).
      expect(floor, code).toBeLessThan(STAGE.floor + STAGE.h * 0.16);
    }
  });

  it.each(FILMS)("%s shows all eight of its frames, and has everybody on the stage", (code) => {
    const { beats, still, cast } = sceneOf({ code });
    expect(new Set(beats.map(([slot]) => slot))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(beats.map(([slot]) => slot)).toContain(still);
    const { moves = [], puff = {}, set, falls = {} } = filmOf(code)!;
    for (const [, [from, to]] of cast)
      for (const x of [from ?? to, to]) {
        expect(x).toBeGreaterThan(20);
        expect(x).toBeLessThan(STAGE.w - 20);
      }
    for (const { beats: over } of moves) {
      expect(over[0]).toBeLessThanOrEqual(over[1]);
      expect(over[1]).toBeLessThan(beats.length);
    }
    for (const [from, to, high] of [...(puff.in ?? []), ...(puff.out ?? [])]) {
      expect(from).toBeLessThan(to);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThanOrEqual(STAGE.w);
      expect(high).toBeLessThan(STAGE.h);
    }
    if (set) {
      expect(beats.map(([slot]) => slot)).toContain(set.slot);
      expect(set.parts.length).toBeGreaterThan(0);
    }
    for (const id of Object.keys(falls)) expect(cast.map(([who]) => who)).toContain(id);
  });

  it("cover what comes out of nowhere and goes there, but for what he has in his hands", () => {
    const films = FILMS.map((code) => filmOf(code)!);
    // The wool, the turtle's shell and the paper are no more than that; the four bring nothing.
    const begin = films.filter((f) => !f.puff?.in && !f.set && !f.moves && f.way !== "here");
    expect(begin.map((f) => f.code)).toEqual(["i02", "i10", "i21", "i30"]);
    // The ribbon's end round the rabbit, and a tail that was only spread.
    expect(films.filter((f) => !f.puff?.out).map((f) => f.code)).toEqual(["i07", "i21"]);
  });

  it("change what is on the stage behind a puff of cloud, and it clears", () => {
    for (const code of FILMS) {
      const { puff } = filmOf(code)!;
      const up: Record<string, number[]> = {};
      let left = 0;
      run(code, "fetched", ({ pictures, puffs }, phase) => {
        if (phase === "after") expect(pictures.filter(ofScene), code).toEqual([]);
        (up[phase] ??= []).push(puffs[0]?.grown ?? 0);
        left = puffs.length;
      });
      // Full as the one picture gives way to the other.
      if (puff?.in) expect(up.act[0], `${code} in`).toBeGreaterThan(0.85);
      else expect(up.act[0], code).toBe(0);
      if (puff?.out) {
        expect(up.after[0], `${code} out`).toBeGreaterThan(0.85);
        expect(up.after[0], `${code} out`).toBeLessThan(1.2);
      } else expect(up.after[0], code).toBe(0);
      expect(left, code).toBe(0);
    }
  });

  it("have in what a friend drops to the floor on before they begin", () => {
    for (const code of FILMS)
      for (const id of Object.keys(filmOf(code)!.falls ?? {}) as FriendId[]) {
        const { first } = sheetsOf({ scene: sceneOf({ code }), entrance: "there" });
        expect(first, `${code} ${id}`).toContain(friendOf(id).you[0]);
      }
  });

  it("take what was set up for them away behind a cloud when it's called off before it began", () => {
    const sets = FILMS.filter((code) => filmOf(code)!.set);
    expect(sets.length).toBeGreaterThan(10);
    for (const code of sets) {
      const scene = sceneOf({ code });
      const play = createPlay({ scene, entrance: "walk" }, 0, dice(4));
      for (let now = 0; now <= 1200; now += 20) play.frame(now);
      expect(play.phase()).toBe("enter");
      play.cut(1200);
      play.gone(1200);
      let went = 0;
      for (let now = 1200; now < 3000; now += 10) {
        const { pictures, puffs } = play.frame(now);
        const set = pictures.some(ofSet);
        // Either what was set up, with the friend in it, or the friend: never both, never none.
        expect(pictures.filter((p) => !ofSet(p)).length, `${code} at ${now}`).toBe(
          set ? 0 : scene.cast.length
        );
        if (!set && !went) {
          went = now;
          expect(puffs[0]?.grown, code).toBeCloseTo(1, 1);
        }
      }
      expect(went, code).toBeGreaterThan(1200);
      const [[id]] = scene.cast;
      expect(play.actor(id)!.x(), code).toBe(filmOf(code)!.set!.at ?? scene.cast[0][1][1]);
    }
  });

  it("let friends who were up on something down to the floor", () => {
    let some = 0;
    for (const code of FILMS)
      for (const [id, high] of Object.entries(filmOf(code)!.falls ?? {})) {
        const ys: number[] = [];
        run(code, "there", ({ pictures }, phase) => {
          const it = pictures.find((p) => p.key.startsWith(id));
          if (phase === "after" && it) ys.push(it.y);
        });
        some++;
        expect(ys[0], `${code} ${id}`).toBeGreaterThan(high * 0.9);
        expect(ys[ys.length - 1], `${code} ${id}`).toBe(0);
      }
    expect(some).toBeGreaterThan(3);
  });

  it("bring the curtain down before the two who stand there", () => {
    let together = 0;
    run("i15", "walk", ({ pictures, amr }, phase) => {
      if (phase !== "act" || !amr) return;
      together++;
      const curtain = pictures.filter(ofScene);
      expect(curtain.map((p) => p.key)).toEqual(["act.part"]);
      expect(curtain[0].crop).toBeDefined();
    });
    expect(together).toBeGreaterThan(20);
  });

  it("send him down behind the panel's edge first where he comes up from there", () => {
    const below = FILMS.filter((code) => filmOf(code)!.way === "below");
    expect(below).toEqual(["i23"]);
    const deep: number[] = [];
    run("i23", "fetched", ({ amr }, phase) => {
      if (phase === "meet" && amr) deep.push(amr.y);
    });
    expect(deep[0]).toBeCloseTo(0);
    expect(Math.min(...deep)).toBeLessThan(0);
  });

  it.each(FILMS)("%s leaves the friends on their feet wherever it's cut short", (code) => {
    const scene = sceneOf({ code });
    for (const entrance of ["there", "fetched", "walk"] as const)
      for (const at of [300, 1300, 2600, 4000, 5500, 7500]) {
        const play = createPlay({ scene, entrance }, 0, dice(4));
        for (let now = 0; now <= at; now += 25) {
          if (now === 1000) play.landed(now);
          play.frame(now);
        }
        if (play.phase() === "leaving" || play.phase() === "stay") continue;
        play.cut(at);
        play.gone(at + 50);
        for (let now = at + 50; now < at + 6000; now += 50) play.frame(now);
        const { pictures, amr, puffs } = play.frame(at + 6000);
        expect(amr).toBeNull();
        expect(puffs).toEqual([]);
        expect(pictures.filter(ofScene), `${entrance} at ${at}`).toEqual([]);
        expect(pictures, `${entrance} at ${at}`).toHaveLength(scene.cast.length);
      }
  });
});

describe("its larger pictures", () => {
  it("are there for every stage sheet, at one size up", () => {
    expect(Object.keys(SHARP_SHEETS).sort()).toEqual(Object.keys(STAGE_SHEETS).sort());
    for (const { src } of Object.values(SHARP_SHEETS))
      expect(existsSync(path.join(process.cwd(), "public", src)), src).toBe(true);
    expect(Object.keys(PACKS).length).toBeGreaterThan(0);
  });
});

describe("the head script", () => {
  const run = (
    pathname: string,
    stored: string | null,
    connection: { saveData?: boolean; effectiveType?: string } = {}
  ) => {
    const setAttribute = vi.fn();
    new Function("location", "localStorage", "document", "navigator", OPENING_BOOT_SCRIPT)(
      { pathname },
      { getItem: () => stored },
      { documentElement: { setAttribute } },
      { connection }
    );
    return setAttribute.mock.calls;
  };
  it("names the next place on home, unless it's the room the page brings along", () => {
    expect(run("/", '{"place":"roof"}')).toEqual([[OPENING_PLACE_ATTR, "roof"]]);
    expect(run("/", '{"place":"room"}')).toEqual([]);
    expect(run("/", null)).toEqual([]);
    expect(run("/retro", '{"place":"roof"}')).toEqual([]);
  });
  it("never holds the room back where bytes are counted, nor breaks on nonsense", () => {
    expect(run("/", '{"place":"roof"}', { saveData: true })).toEqual([]);
    expect(run("/", '{"place":"roof"}', { effectiveType: "3g" })).toEqual([]);
    expect(run("/", '{"place":"roof"}', { effectiveType: "4g" })).toHaveLength(1);
    expect(run("/", "{")).toEqual([]);
    expect(run("/", "null")).toEqual([]);
  });
});

describe("home's first download", () => {
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
  it("has the panel and the room in it, and loads the show and its cast afterwards", () => {
    const panel = read("src/components/home/opening/opening-panel.tsx");
    const statics = Array.from(panel.matchAll(/^import[^;]*?from\s+["']([^"']+)["']/gm)).map(
      (m) => m[1]
    );
    expect(statics.filter((s) => /mascot|opening-show|places|play/.test(s))).toEqual([]);
    expect(panel).toMatch(/import\("\.\/opening-show"\)/);
    expect(panel).toMatch(/ssr:\s*false/);
  });
});

describe("what stands before what", () => {
  it("keeps the figures behind the near layer, and the caption and the button before it", () => {
    const css = readFileSync(
      path.join(process.cwd(), "src/components/home/opening/opening.module.css"),
      "utf8"
    );
    const layer = (name: string) =>
      Number(new RegExp(`\\n\\.${name} \\{[^}]*?z-index: (\\d+)`).exec(css)?.[1] ?? NaN);
    // A layer on the show itself would put the caption behind the plant with the figures.
    expect(layer("show")).toBeNaN();
    expect(layer("canvas")).toBeLessThan(layer("near"));
    expect(layer("caption")).toBeGreaterThan(layer("near"));
    expect(layer("again")).toBeGreaterThan(layer("near"));
  });
});
