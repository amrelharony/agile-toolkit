import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import spec from "../../docs/mascot/context-sheets.json";
import companion from "../../docs/mascot/companion-scenes.json";
import expansion from "../../docs/mascot/expansion-sheets.json";
import type { MascotReaction } from "@/lib/agent/mascot/store";
import {
  momentsNow,
  OCCASION_SCENES,
  PLAY_SCENES,
  WEATHER_SCENES,
  type MomentInput,
} from "@/lib/agent/mascot/context/moments";
import { fetchVisitorWeather, type WeatherNow } from "@/lib/agent/mascot/context/weather";
import { sceneForAction } from "@/lib/agent/mascot/use-tool-reactions";
import { SCENES } from "@/components/agent/mascot/engine/scenes";
import { FRAMES as MANIFEST } from "@/components/agent/mascot/mascot-packs";
import { VISITOR_FRAMES } from "@/components/agent/mascot/visitor-data";
import { PACKS } from "@/components/agent/mascot/mascot-packs";
import { clip, clipFrames, s as step, type FrameRef } from "@/components/agent/mascot/engine/clips";
import {
  actClip,
  chooseShot,
  clipShipped,
  reactionSeconds,
  shippedScene,
} from "@/components/agent/mascot/engine/sprite-poses";
import {
  installContextSenses,
  pickGreeting,
  pickPastime,
  type ContextHooks,
} from "@/components/agent/mascot/engine/interactions/context";

const specFrames = new Set(spec.sheets.flatMap((s) => s.slots.map((slot) => slot.id)));
/** The companion scenes' frames (docs/mascot/companion-scenes.json), baked and built apart. */
const companionFrames = new Set(companion.sheets.flatMap((s) => s.slots.map((slot) => slot.id)));
/** The expansion scenes' frames (docs/mascot/expansion-sheets.json, X001–X124), built apart too. */
const expansionFrames = new Set(expansion.sheets.flatMap((s) => s.slots.map((slot) => slot.id)));
/** Sheets drawn and built into packs so far; the tool sheets (S65 on) arrive in batches. */
const builtSheets = spec.sheets.filter((s) => s.pack in PACKS);
const builtFrames = new Set([
  ...Object.keys(VISITOR_FRAMES),
  ...builtSheets.flatMap((s) => s.slots.map((slot) => slot.id)),
  ...companion.sheets.filter((s) => s.pack in PACKS).flatMap((s) => s.slots.map((x) => x.id)),
  ...expansion.sheets.filter((s) => s.pack in PACKS).flatMap((s) => s.slots.map((x) => x.id)),
]);
const sheetNumber = (s: { sheet: string }) => Number(s.sheet.slice(1));

describe("the scenes and their sheets", () => {
  it("draws every scene from frames the context, companion, visitor or expansion sheets ask for", () => {
    for (const [name, c] of Object.entries(SCENES)) {
      for (const f of clipFrames(c)) {
        if (f.startsWith("base:")) continue;
        const known =
          specFrames.has(f) ||
          companionFrames.has(f) ||
          expansionFrames.has(f) ||
          (/^a\d{3}\.[1-8]$/.test(f) && f in MANIFEST) || // the album: mascot-album.test.ts
          f in VISITOR_FRAMES;
        expect(known, `${name}: ${f}`).toBe(true);
      }
    }
  });

  it("puts every pose that's been built into some scene", () => {
    const used = new Set(Object.values(SCENES).flatMap(clipFrames));
    // An expansion sheet whose final beats are drawn wrong ends on `last` until they're
    // redrawn; its later beats stay in the pack, so a redraw needs only a rebuild.
    const heldBack = new Set(
      (expansion.sheets as Array<{ slots: Array<{ id: string }>; last?: number }>).flatMap((s) =>
        s.last ? s.slots.slice(s.last).map((x) => x.id) : []
      )
    );
    expect(
      Array.from(builtFrames).filter((f) => !used.has(f as never) && !heldBack.has(f))
    ).toEqual([]);
  });

  it("has built every context sheet, S11 to S64", () => {
    const context = spec.sheets.filter((s) => sheetNumber(s) <= 64);
    expect(context).toHaveLength(54);
    expect(context.filter((s) => !(s.pack in PACKS)).map((s) => s.sheet)).toEqual([]);
  });

  it("names only scenes that exist, wherever they're asked for", () => {
    const asked = [
      ...Object.values(OCCASION_SCENES).flat(),
      ...Object.values(WEATHER_SCENES).flat(),
      ...PLAY_SCENES,
      "lights.dark",
      "lights.light",
      "phone.low",
      "phone.charged",
      "focus",
      "focus.music",
      "iftar",
      "suhoor",
      "sweets",
      "fireworks",
      "reading",
      "coffee",
      "breakfast",
      "koshary",
      "evening",
      "late",
      "weekend",
      "winter",
      "summer",
      "school",
    ];
    for (const s of asked) expect(SCENES[s], s).toBeDefined();
    // And the toolkit's own moments.
    for (const action of [
      "card_added",
      "vote_cast",
      "votes_revealed",
      "timer_started",
      "kudos_sent",
    ]) {
      const scene = sceneForAction(
        action,
        () => true,
        () => 0
      );
      expect(scene && SCENES[scene], action).toBeTruthy();
    }
  });

  it("gives each sheet one pack, eight frames with its stance, and frame ids named after it", () => {
    const n = spec.sheets.length;
    // Numbered S11 on, with no gaps: S01–S10 are the live sheets.
    expect(spec.sheets.map(sheetNumber)).toEqual(Array.from({ length: n }, (_, i) => i + 11));
    const packs = new Set(spec.sheets.map((s) => s.pack));
    expect(packs.size).toBe(n);
    for (const s of spec.sheets) {
      expect(s.slots).toHaveLength(7);
      for (const slot of s.slots) expect(slot.id.startsWith(`${s.pack}.`)).toBe(true);
    }
    expect(specFrames.size).toBe(n * 7);
  });

  it("puts each sheet in one group and one round, ten tool sheets to a batch", () => {
    const groups = new Set(spec.groups.map((g) => g.id));
    for (const s of spec.sheets) expect(groups.has(s.group), s.sheet).toBe(true);
    const inRounds = spec.rounds.flatMap((r) => r.sheets);
    expect([...inRounds].sort()).toEqual(spec.sheets.map((s) => s.sheet).sort());
    const tools = spec.rounds.filter((r) => r.title.startsWith("Tools"));
    expect(tools.map((r) => r.sheets.length)).toEqual([10, 10, 10, 10, 10]);
  });
});

const shotFor = (reaction: MascotReaction, ready: (pack: string) => boolean = () => true) =>
  chooseShot({
    drag: null,
    reaction,
    micro: null,
    talking: false,
    look: null,
    reducedMotion: false,
    speed: 1,
    ready,
  });

describe("a scene whose sheet has shipped", () => {
  it("is every scene: each scene's sheet is in the manifest", () => {
    for (const name of Object.keys(SCENES)) expect(shippedScene(name), name).toBeDefined();
  });

  it("plays its clip, timed by its steps, once its pack is in", () => {
    const r: MascotReaction = "scene:rain";
    expect(actClip(r)).toBe(SCENES.rain);
    expect(reactionSeconds(r)).toBeGreaterThan(1);
    const shot = shotFor(r);
    expect(shot.anim).toBe("clip");
    expect(shot.key).toBe("clip:scene:rain");
  });

  it("stands in its live-sheet pose while the pack loads", () => {
    const shot = shotFor("scene:rain", () => false);
    expect(shot.anim).toBe("frames");
    expect(shot.needs).toEqual(["rain"]);
  });

  it("plays for a toolkit action", () => {
    expect(sceneForAction("votes_revealed", (s) => shippedScene(s) !== undefined)).toBe(
      "poker.reveal"
    );
  });
});

describe("a scene whose sheet hasn't shipped", () => {
  const unshipped = clip("scene:unshipped", "review", [step("nope.frame" as FrameRef, 500)]);

  it("is held back: one frame missing from the manifest is enough", () => {
    expect(clipShipped(unshipped)).toBe(false);
    expect(clipShipped(SCENES.rain)).toBe(true);
  });

  it("plays nothing, takes no time, and leaves him as he was, if it isn't a scene at all", () => {
    const r: MascotReaction = "scene:no-such-scene";
    expect(shippedScene("no-such-scene")).toBeUndefined();
    expect(actClip(r)).toBeUndefined();
    expect(reactionSeconds(r)).toBe(0);
    expect(shotFor(r).anim).toBe("idle");
  });

  it("gets the pose an action always had, not its scene", () => {
    expect(sceneForAction("votes_revealed", () => false)).toBeNull();
  });
});

const weather = (w: Partial<WeatherNow> = {}): WeatherNow => ({
  code: 0,
  temp: 24,
  feels: 24,
  wind: 5,
  gusts: 10,
  isDay: true,
  dust: null,
  sunrise: null,
  sunset: null,
  south: false,
  ...w,
});

/**
 * A moment of the visitor's day: `when` is their local clock ("2026-10-06 09:00"),
 * or an instant ("…Z") where only the instant matters.
 */
function at(when: string, w: WeatherNow | null = null, path = "/"): MomentInput {
  const m = when.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
  const now = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : new Date(when);
  return { now, weather: w, path, weekend: [5, 6] };
}
const ids = (input: MomentInput) => momentsNow(input).map((m) => m.id);

describe("moments", () => {
  it("puts the day's occasion first, then the weather, then the hour", () => {
    // 6 October 2026 is a Tuesday: no weekend in Egypt.
    const m = ids(at("2026-10-06 09:00", weather({ code: 63 })));
    expect(m.slice(0, 3)).toEqual(["oct-6", "weather:rain", "coffee"]);
  });

  it("breaks the fast at sunset in Ramadan, and keeps food out of the day", () => {
    const sunset = "2027-02-10T15:40:00.000Z";
    const noon = ids(at("2027-02-10 12:00", weather({ sunset })));
    expect(noon).toContain("ramadan");
    expect(noon).not.toContain("lunch");
    expect(noon).not.toContain("iftar");
    expect(ids(at("2027-02-10T15:30:00Z", weather({ sunset })))[0]).toBe("iftar");
    expect(ids(at("2027-02-10T18:00:00Z", weather({ sunset })))).toContain("ramadan-night");
    expect(ids(at("2027-02-11 02:00"))[0]).toBe("suhoor");
  });

  it("falls back to Cairo's sunset when the visitor's weather isn't known", () => {
    // Cairo's sunset on 10 February 2027 is about 17:40 there, 15:40 UTC.
    expect(ids(at("2027-02-10T15:45:00Z"))[0]).toBe("iftar");
  });

  it("brings out the fireworks on a festive evening", () => {
    expect(ids(at("2026-10-06 20:00"))).toContain("fireworks");
    expect(ids(at("2026-10-06 10:00"))).not.toContain("fireworks");
  });

  it("knows the visitor's weekend, and turns the seasons round in the south", () => {
    // Friday 6 November 2026.
    expect(ids(at("2026-11-06 13:00"))).toContain("weekend");
    expect(ids(at("2026-11-06 18:00"))).not.toContain("evening");
    expect(ids(at("2026-07-15 13:00"))).toContain("summer");
    expect(ids(at("2026-07-15 13:00", weather({ south: true })))).toContain("winter");
  });

  it("reads on the comics pages", () => {
    expect(ids(at("2026-11-04 13:00", null, "/comics/ep/3"))).toContain("comics");
  });
});

describe("choosing a scene", () => {
  const all = () => true;

  it("greets with the first moment not marked today", () => {
    const moments = momentsNow(at("2026-10-06 09:00", weather({ code: 63 })));
    expect(pickGreeting(moments, {}, "2026-10-06", all)?.scene).toBe("flag");
    expect(pickGreeting(moments, { "oct-6": "2026-10-06" }, "2026-10-06", all)?.scene).toBe("rain");
    // Yesterday's mark doesn't count.
    expect(pickGreeting(moments, { "oct-6": "2026-10-05" }, "2026-10-06", all)?.scene).toBe("flag");
  });

  it("skips a moment whose greeting hasn't shipped", () => {
    const moments = momentsNow(at("2026-10-06 09:00", weather({ code: 63 })));
    expect(pickGreeting(moments, {}, "2026-10-06", (s) => s === "rain")?.scene).toBe("rain");
    expect(pickGreeting(moments, {}, "2026-10-06", () => false)).toBeNull();
  });

  it("passes the time with the day's scenes or a game, never the same twice", () => {
    const moments = momentsNow(at("2026-11-04 13:00", weather({ code: 63 })));
    const seen = new Set<string>();
    let last: string | null = null;
    for (let i = 0; i < 200; i++) {
      const s = pickPastime(moments, all, () => (i * 0.137) % 1, last);
      expect(s).not.toBe(last);
      seen.add(s!);
      last = s;
    }
    expect(seen.has("rain")).toBe(true);
    expect(pickPastime(moments, () => false, Math.random, null)).toBeNull();
  });
});

/** The same evenly spread picks on every run. */
function seeded() {
  let i = 0;
  return () => (i++ * 0.6180339887) % 1;
}

describe("installContextSenses", () => {
  let acted: MascotReaction[];
  let wanted: string[][];
  let store: Map<string, string>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 6, 9, 0)); // 09:00 on the visitor's clock
    acted = [];
    wanted = [];
    store = new Map();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.removeAttribute("data-theme");
  });

  function install(over: Partial<ContextHooks> = {}) {
    return installContextSenses({
      act: (r) => acted.push(r),
      allow: () => true,
      busy: () => false,
      want: (p) => wanted.push(p),
      path: () => "/",
      weather: async () => weather({ code: 63 }),
      weekend: () => [5, 6],
      shipped: () => true,
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
      ...over,
    });
  }

  it("can read a battery snapshot without browser support for change events", async () => {
    vi.stubGlobal("navigator", { getBattery: async () => ({ charging: false, level: 0.1 }) });
    try {
      const c = install();
      await vi.advanceTimersByTimeAsync(4500);
      expect(acted).toContain("scene:phone.low");
      c.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("greets once he's settled, and only once a day", async () => {
    const c = install();
    await vi.advanceTimersByTimeAsync(5000);
    expect(acted).toEqual([]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(acted).toEqual(["scene:flag"]);
    c.dispose();

    acted = [];
    const again = install();
    await vi.advanceTimersByTimeAsync(7000);
    // The flag is marked for today, so the next moment greets.
    expect(acted).toEqual(["scene:rain"]);
    again.dispose();
  });

  it("loads a tool's packs as soon as its page opens", () => {
    let path = "/planning-poker";
    const c = install({ path: () => path });
    expect(wanted).toEqual([["poker"]]);
    path = "/retro";
    c.check();
    expect(wanted[1]).toEqual(expect.arrayContaining(["sticky", "kudos"]));
    // A tool sheet's own pack (S74, Impediments).
    path = "/impediments";
    c.check();
    expect(wanted[2]).toEqual(["blocker"]);
    // The comics load the idea he takes from a story read to its end, and (stories
    // are read at /comics?ep=NN) the reader's first feedback.
    path = "/comics";
    c.check();
    expect(wanted[3]).toEqual(["comic", "x017"]);
    // A page with no tool loads nothing more.
    path = "/settings";
    c.check();
    expect(wanted).toHaveLength(4);
    c.dispose();
  });

  it("does nothing at all until a sheet has shipped", async () => {
    const c = install({ shipped: () => false });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(c.play()).toBe(false);
    document.documentElement.dataset.theme = "light";
    document.documentElement.dataset.theme = "dark";
    await vi.advanceTimersByTimeAsync(2000);
    expect(acted).toEqual([]);
    c.dispose();
  });

  it("holds back while someone's engaged with him", async () => {
    const c = install({ busy: () => true });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(acted).toEqual([]);
    expect(c.play()).toBe(false);
    c.dispose();
  });

  it("reaches for the torch when the theme goes dark", async () => {
    document.documentElement.dataset.theme = "light";
    const c = install();
    document.documentElement.dataset.theme = "dark";
    await vi.advanceTimersByTimeAsync(700);
    expect(acted).toContain("scene:lights.dark");
    c.dispose();
  });

  /** Every scene he'd pass the time with now, on a page with no stories of its own. */
  function pastimes(c: ReturnType<typeof install>, played: string[]) {
    played.length = 0;
    for (let i = 0; i < 300; i++) c.play();
    return new Set(played);
  }

  it("asks about the weather again in a tab left open, once per half hour, answered or not", async () => {
    let asked = 0;
    const c = install({
      weather: async () => {
        asked++;
        return null;
      },
    });
    expect(asked).toBe(1);
    // The ticker looks every second.
    const tick = async (minutes: number) => {
      for (let i = 0; i < minutes * 60; i++) {
        vi.setSystemTime(Date.now() + 1000);
        c.check();
      }
      await vi.advanceTimersByTimeAsync(0);
    };
    await tick(29);
    expect(asked).toBe(1);
    await tick(2);
    expect(asked).toBe(2);
    await tick(60);
    expect(asked).toBe(4);
    c.dispose();
  });

  it("puts yesterday's night away in a tab left open into a day of the Ramadan fast", async () => {
    const played: string[] = [];
    // 20 February 2027, 21:00 in Cairo: a clear night, the sun long down.
    vi.setSystemTime(new Date("2027-02-20T19:00:00Z"));
    let reading: WeatherNow | null = weather({ isDay: false, sunset: "2027-02-20T15:47:00.000Z" });
    const c = install({
      weather: async () => reading,
      played: (scene) => void played.push(scene),
      random: seeded(),
    });
    await vi.advanceTimersByTimeAsync(0);
    const night = pastimes(c, played);
    expect(night).toContain("sweets");
    expect(night).toContain("stars");

    // Back at the tab at 13:00 the next day, before any new answer.
    vi.setSystemTime(new Date("2027-02-21T11:00:00Z"));
    const food = ["sweets", "sweets.more", "sweets.qatayef"];
    const stale = pastimes(c, played);
    for (const scene of [...food, "stars", "stars.scope", "stars.wish"]) {
      expect(stale).not.toContain(scene);
    }

    // The next look asks, and the day's own weather is back in his pastimes.
    reading = weather({ isDay: true, sunset: "2027-02-21T15:48:00.000Z" });
    c.check();
    await vi.advanceTimersByTimeAsync(0);
    const day = pastimes(c, played);
    expect(day).toContain("sun");
    for (const scene of food) expect(day).not.toContain(scene);
    c.dispose();
  });

  it("keeps the last reading through one question that got no answer", async () => {
    const played: string[] = [];
    let reading: WeatherNow | null = weather({ code: 63 });
    const c = install({
      weather: async () => reading,
      played: (scene) => void played.push(scene),
      random: seeded(),
    });
    await vi.advanceTimersByTimeAsync(0);
    reading = null;
    vi.setSystemTime(Date.now() + 40 * 60_000);
    c.check();
    await vi.advanceTimersByTimeAsync(0);
    expect(pastimes(c, played)).toContain("rain");
    vi.setSystemTime(Date.now() + 60 * 60_000);
    expect(pastimes(c, played)).not.toContain("rain");
    c.dispose();
  });

  it("passes the time when asked, loading the pack first", async () => {
    const c = install();
    expect(c.play()).toBe(true);
    await vi.advanceTimersByTimeAsync(700);
    expect(acted).toHaveLength(1);
    expect(acted[0]).toMatch(/^scene:/);
    c.dispose();
  });
});

describe("fetchVisitorWeather", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    sessionStorage.clear();
  });

  it("asks once per half hour, remembering even that the place is unknown", async () => {
    const spy = vi.fn(async () => new Response(null, { status: 204 }));
    globalThis.fetch = spy as unknown as typeof fetch;
    expect(await fetchVisitorWeather({ now: 0 })).toBeNull();
    expect(await fetchVisitorWeather({ now: 60_000 })).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    await fetchVisitorWeather({ now: 31 * 60_000 });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("asks again after a server error, and ignores a reading that makes no sense", async () => {
    globalThis.fetch = vi.fn(
      async () => new Response("x", { status: 500 })
    ) as unknown as typeof fetch;
    expect(await fetchVisitorWeather({ now: 0 })).toBeNull();
    globalThis.fetch = vi.fn(async () => Response.json({ code: "x" })) as unknown as typeof fetch;
    expect(await fetchVisitorWeather({ now: 1 })).toBeNull();
    const w = weather({ code: 61 });
    sessionStorage.clear();
    globalThis.fetch = vi.fn(async () => Response.json(w)) as unknown as typeof fetch;
    expect(await fetchVisitorWeather({ now: 2 })).toEqual(w);
  });
});
