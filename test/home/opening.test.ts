import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  FIRST,
  OPENINGS,
  actOf,
  castNames,
  isEvening,
  openingOf,
  type PlaceId,
} from "@/components/home/opening/openings";
import { pickOpening } from "@/components/home/opening/pick";
import {
  ENTRANCES,
  STAGE,
  createPlay,
  entrancesFor,
  packsOf,
  placeOn,
  sheetsOf,
  type Entrance,
  type Play,
  type PlayPlan,
} from "@/components/home/opening/play";
import { SHARP_SHEETS } from "@/components/agent/mascot/engine/company/sharp-sheets";
import { STAGE_SHEETS } from "@/components/agent/mascot/engine/company/stage-sheets";
import { standsOf } from "@/components/agent/mascot/engine/company/visit";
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
    expect(OPENINGS.length).toBeGreaterThanOrEqual(75);
    expect(new Set(OPENINGS.map((o) => o.code)).size).toBe(OPENINGS.length);
    for (const o of OPENINGS) {
      expect(actOf(o)?.title, o.code).toBeTruthy();
      expect(places, o.code).toContain(o.place);
      expect(tools, `${o.code}: ${o.tool}`).toContain(o.tool);
    }
    for (const place of places)
      expect(OPENINGS.filter((o) => o.place === place).length, place).toBeGreaterThan(8);
  });

  it("bring every one of the 29 friends on", () => {
    const seen = new Set(OPENINGS.flatMap((o) => standsOf(actOf(o)).cast.map(([id]) => id)));
    expect(seen.size).toBe(29);
  });

  it("say who's on in words", () => {
    expect(castNames(["duck"])).toBe("Rubber Duck Analyst");
    expect(castNames(["duck", "octopus"])).toBe("Duck and Octopus");
    expect(castNames(["hippo", "ahwa"])).toBe("HiPPO and Ahwa Cup");
    expect(castNames(standsOf(actOf(openingOf(FIRST)!)).cast.map(([id]) => id))).toMatch(
      /friends$/
    );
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

  it("goes somewhere else with somebody else, visit after visit", () => {
    const kept = memory();
    const random = dice(5);
    let last = pickOpening(kept, NOON, random);
    // The last few of a pack have less to choose from.
    for (let i = 0; i < 50; i++) {
      const next = pickOpening(kept, NOON, random);
      expect(next.code).not.toBe(last.code);
      expect(next.place, `${last.code} then ${next.code}`).not.toBe(last.place);
      const cast = (o: typeof next) => standsOf(actOf(o)).cast.map(([id]) => id);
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
  throw new Error(`${plan.act.code}/${plan.entrance} never ends`);
}

describe("how one is staged", () => {
  it("fits the drawing it stands in", () => {
    const [, , w, h] = HOME_HERO.viewBox.split(" ").map(Number);
    expect(STAGE.w / STAGE.h).toBeCloseTo(w / h, 2);
  });

  it.each(OPENINGS.map((o) => [o.code, o] as const))("%s runs to its end, on the stage", (_, o) => {
    const act = actOf(o);
    const { amr } = placeOn(act);
    for (const x of amr) {
      expect(x).toBeGreaterThan(40);
      expect(x).toBeLessThan(STAGE.w - 30);
    }
    for (const entrance of Array.from(new Set(entrancesFor(act, o.place)))) {
      const phases = new Set<string>();
      const ms = watch({ act, entrance }, (play) => phases.add(play.phase()));
      expect(phases).toContain("act");
      // Long enough to be a scene, short enough to be an opening.
      expect(ms, entrance).toBeGreaterThan(3000);
      expect(ms, entrance).toBeLessThan(26_000);
    }
  });

  it("has only one Amr on at any time", () => {
    for (const o of OPENINGS) {
      const act = actOf(o);
      if (!standsOf(act).amr) continue;
      for (const entrance of ["walk", "there"] as const) {
        const play = createPlay({ act, entrance }, 0, dice(2));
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
    for (const o of OPENINGS.slice(0, 20)) {
      const act = actOf(o);
      for (const entrance of Array.from(new Set(entrancesFor(act, o.place)))) {
        const plan = { act, entrance };
        const packs = packsOf(plan);
        const sheets = sheetsOf(plan);
        const known = { packs: new Set(packs.first), sheets: new Set(sheets.first) };
        const play = createPlay(plan, 0, dice(3));
        for (let now = 0; now < 40_000 && play.phase() !== "leaving"; now += 50) {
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
    act: actOf(openingOf("a179")!),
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
    const used = new Set(OPENINGS.flatMap((o) => entrancesFor(actOf(o), o.place)));
    expect([...Array.from(used), "fetched"].sort()).toEqual([...ENTRANCES].sort());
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
