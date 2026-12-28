/**
 * What on the page brings Amr or a friend out to it (engine/outing/occasions.ts), and how
 * often it may (engine/outing/gate.ts with the real senses).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/agent/mascot/context/weather", async (real) => ({
  ...(await real<typeof import("@/lib/agent/mascot/context/weather")>()),
  fetchVisitorWeather: () => Promise.resolve(null),
}));

import { PAGE_ACTS, type Occasion } from "@/components/agent/mascot/engine/outing/acts";
import { weightOf } from "@/components/agent/mascot/engine/outing/choose";
import {
  MISSED_MS,
  __resetOutingForTests,
  callOuting,
  mayAnswer,
  mountOuting,
  noteOuting,
  type OutingCall,
} from "@/components/agent/mascot/engine/outing/gate";
import { installOccasions, occasionOf } from "@/components/agent/mascot/engine/outing/occasions";
import {
  __resetCompanyForTests,
  mayDropIn,
  noteVisit,
  mountCompany,
} from "@/components/agent/mascot/engine/company/gate";
import { installSenses } from "@/components/agent/mascot/engine/senses";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";

const page = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};
let dispose = () => {};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 14) });
  __resetCompanyForTests();
  __resetOutingForTests();
  useMascotStore.getState().reset();
  useMascotStore.getState().setReady(true);
});
afterEach(() => {
  dispose();
  dispose = () => {};
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  __resetCompanyForTests();
  __resetOutingForTests();
  useMascotStore.getState().reset();
});

describe("what a press was", () => {
  it.each<[string, Occasion]>([
    [`<button>Start</button>`, "press"],
    [`<button aria-label="Copy link">x</button>`, "copy"],
    [`<button>Delete sprint</button>`, "delete"],
    [`<button>Clear all</button>`, "clear"],
    [`<button aria-label="Add to favourites"></button>`, "favorite"],
    [`<button>Add item</button>`, "added"],
    [`<button>Load an example</button>`, "demo"],
    [`<button role="tab">Board</button>`, "tab"],
    [`<button role="switch" aria-checked="false">Dots</button>`, "toggle-on"],
    [`<button role="switch" aria-checked="true">Dots</button>`, "toggle-off"],
    [`<button aria-expanded="false">How this works</button>`, "open"],
    [`<button aria-expanded="true">How this works</button>`, "close"],
    [`<button aria-haspopup="menu" aria-expanded="false">More</button>`, "menu-open"],
  ])("%s", (html, said) => {
    expect(occasionOf(page(html))).toBe(said);
  });
});

describe("listening to the page", () => {
  const heard: Array<[Occasion, Element | null]> = [];
  let open = true;
  const listen = () => {
    heard.length = 0;
    open = true;
    dispose = installOccasions({ on: (o, el) => void heard.push([o, el]), open: () => open });
  };
  const press = (el: Element) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));

  it("tells a press from impatience, once the page has settled", () => {
    const button = page(`<button>Start</button>`);
    listen();
    press(button);
    expect(heard).toEqual([]);
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([["press", button]]);
    press(button);
    press(button);
    press(button);
    vi.advanceTimersByTime(500);
    expect(heard[1]).toEqual(["presses", button]);
  });

  it("says nothing of a press on him, or while nobody would come", () => {
    const his = page(`<div data-amr-button><button>Amr</button></div>`).firstElementChild!;
    listen();
    press(his);
    vi.advanceTimersByTime(500);
    const button = page(`<button>Start</button>`);
    open = false;
    press(button);
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([]);
  });

  it("hears a box ticked, native and the site's own, a missing field and a slider let go", () => {
    const native = page(`<input type="checkbox" />`) as HTMLInputElement;
    listen();
    native.click();
    vi.advanceTimersByTime(500);
    const own = page(`<button role="checkbox" aria-checked="false"></button>`);
    press(own);
    vi.advanceTimersByTime(500);
    const field = page(`<input required />`) as HTMLInputElement;
    field.checkValidity();
    vi.advanceTimersByTime(500);
    const slider = page(`<input type="range" />`);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([
      ["tick", native],
      ["tick", own],
      ["box-empty", field],
      ["slide-end", slider],
    ]);
  });

  it("hears the site's own slider let go of, if it was moved", () => {
    // As the site draws it: the track, its filled part and the knob are all marked alike.
    const mark = `data-orientation="horizontal"`;
    const root = page(`<span ${mark}><span ${mark}><span ${mark}></span></span>
      <span><span role="slider" ${mark} aria-valuenow="20" tabindex="0"></span></span></span>`);
    const track = root.firstElementChild!;
    const knob = root.querySelector("[role='slider']")!;
    const pointer = (type: string, el: Element) =>
      el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    listen();
    pointer("pointerdown", knob);
    pointer("pointerup", knob);
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([]);
    let value = 20;
    [knob, track, track.firstElementChild!, root].forEach((part, i) => {
      pointer("pointerdown", part);
      knob.setAttribute("aria-valuenow", String((value += 5)));
      pointer("pointerup", root);
      vi.advanceTimersByTime(500);
      expect(heard).toHaveLength(i + 1);
      expect(heard[i]).toEqual(["slide-end", knob]);
    });
  });

  it("says where a button was that went with the press, and where the mouse is", () => {
    const told: unknown[] = [];
    const button = page(`<button>Load an example</button>`);
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 300, 80, 32));
    dispose = installOccasions({ on: (...all) => void told.push(all), open: () => true });
    const down = new MouseEvent("pointerdown", { bubbles: true, clientX: 120, clientY: 310 });
    button.dispatchEvent(Object.assign(down, { pointerType: "mouse" }));
    press(button);
    button.remove();
    vi.advanceTimersByTime(500);
    expect(told).toEqual([["demo", null, { at: { x: 140, y: 300 }, mouse: { x: 120, y: 310 } }]]);
  });

  it("knows that nothing came of a greyed-out button, and a missed field from the way there", () => {
    const off = page(`<button aria-disabled="true">Save</button>`);
    listen();
    off.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    vi.advanceTimersByTime(100);
    press(off);
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([["disabled", off]]);
    const field = page(`<input type="text" required />`) as HTMLInputElement;
    field.checkValidity();
    field.focus();
    vi.advanceTimersByTime(500);
    expect(heard[1]).toEqual(["box-empty", field]);
    expect(heard).toHaveLength(2);
  });

  it("takes the message that came of it, and the dialog that opened, over the press", () => {
    const button = page(`<button>Start</button>`);
    listen();
    press(button);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div data-sonner-toast data-type="error">No</div>`
    );
    vi.advanceTimersByTime(500);
    expect(heard[0][0]).toBe("error");
    press(button);
    document.body.insertAdjacentHTML("beforeend", `<div role="dialog" data-state="open"></div>`);
    vi.advanceTimersByTime(500);
    expect(heard[1][0]).toBe("open");
    press(button);
    document.querySelector("[role='dialog']")!.remove();
    vi.advanceTimersByTime(500);
    expect(heard[2]).toEqual(["dialog-close", null]);
  });

  it("takes a dialog shut by a key for what it was, not for the next press", () => {
    const button = page(`<button>Start</button>`);
    listen();
    press(button);
    document.body.insertAdjacentHTML("beforeend", `<div role="dialog" data-state="open"></div>`);
    vi.advanceTimersByTime(500);
    document.querySelector("[role='dialog']")!.remove();
    press(button);
    vi.advanceTimersByTime(500);
    expect(heard.map(([o]) => o)).toEqual(["open", "press"]);
  });

  it("still knows the press that opened a dialog when a field in it takes the focus", () => {
    const button = page(`<button>Start</button>`);
    listen();
    press(button);
    vi.advanceTimersByTime(100);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div role="dialog" data-state="open"><input type="text" /></div>`
    );
    document.querySelector("input")!.focus();
    vi.advanceTimersByTime(500);
    expect(heard.map(([o]) => o)).toEqual(["open"]);
  });

  it("isn't stirred by a link to somewhere else", () => {
    listen();
    for (const [href, target] of [
      ["/velocity", ""],
      ["https://example.com/", ""],
      ["#top", "_blank"],
    ]) {
      const link = page(`<a href="${href}" ${target && `target="${target}"`}>There</a>`);
      link.addEventListener("click", (e) => e.preventDefault());
      press(link);
      vi.advanceTimersByTime(500);
    }
    expect(heard).toEqual([]);
    const here = page(`<a href="#top">Up</a>`);
    press(here);
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([["press", here]]);
  });

  it("knows a rest on a button from the start of a drag", () => {
    const over = (el: Element) => {
      const e = new MouseEvent("pointerover", { bubbles: true });
      Object.defineProperty(e, "pointerType", { value: "mouse" });
      el.dispatchEvent(e);
    };
    const button = page(`<button>Grip</button><button>Other</button>`);
    listen();
    over(button);
    vi.advanceTimersByTime(700);
    button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    vi.advanceTimersByTime(3000);
    expect(heard).toEqual([]);
    button.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    over(button.nextElementSibling!);
    vi.advanceTimersByTime(1500);
    expect(heard).toEqual([["hover", button.nextElementSibling]]);
  });

  it("lets go of the page when it's done", () => {
    const button = page(`<button>Start</button>`);
    listen();
    press(button);
    dispose();
    vi.advanceTimersByTime(500);
    press(button);
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([]);
  });

  it("raises a moment for every scene there is, unless the time that passes brings it", () => {
    /** All that's raised above, by name or by what a control says. */
    const raised: Occasion[] = [
      ...([
        "press",
        "presses",
        "hover",
        "disabled",
        "slide-end",
        "toggle-on",
        "toggle-off",
      ] as const),
      ...([
        "tick",
        "box-empty",
        "favorite",
        "open",
        "close",
        "tab",
        "menu-open",
        "menu-close",
      ] as const),
      ...(["focus", "private", "search", "copy", "delete", "archive", "clear", "save"] as const),
      ...(["message", "good", "error", "fixed", "scroll", "scroll-fast", "dialog-close"] as const),
      ...(["invite", "added", "import", "demo", "compare"] as const),
    ];
    const rect = { left: 0, top: 0, right: 100, bottom: 40 };
    const parts = (["timer", "progress", "chart"] as const).map((kind) => ({
      kind,
      rect,
      fixed: false,
      el: null,
    }));
    const view = { w: 1280, h: 800, left: 0, top: 0, parts, taken: [] };
    const now = { view, recent: [], seen: new Set<string>(), met: [] };
    const never = PAGE_ACTS.filter(
      (a) =>
        ![3, 13, 23].some((hour) => weightOf(a, { ...now, hour }) > 0) &&
        !raised.some((on) => weightOf(a, { ...now, on, hour: 13 }) > 0)
    );
    expect(never.map((a) => [a.code, ...a.on])).toEqual([]);
  });
});

describe("how often", () => {
  const calls: OutingCall[] = [];
  /** Those the visitor brought on; the time that passes may bring one of its own in between. */
  const answers = () => calls.filter((c) => c.on);
  const answer = (yes: boolean) =>
    mountOuting({
      call: (c) => {
        calls.push(c);
        return yes;
      },
      out: () => false,
      back: () => {},
    });
  const install = (reducedMotion = false) => {
    calls.length = 0;
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("pointer: fine"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    dispose = installSenses({ reducedMotion, figure: () => null, want: () => {} });
  };
  const level = (celebrationLevel: "quiet" | "balanced" | "lively") =>
    useNotificationPrefsStore.setState({ celebrationLevel });
  const settle = (ms: number) => {
    for (let t = 0; t < ms; t += 1000) {
      vi.advanceTimersByTime(1000);
      useMascotStore.setState({ reactionQueue: [] });
    }
  };
  afterEach(() => level("balanced"));

  it("answers a press, with the button it was on", () => {
    const button = page(`<button>Start</button>`);
    answer(true);
    install();
    settle(25_000);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([expect.objectContaining({ on: "press", el: button })]);
  });

  it("isn't put off by his own small answer to a box ticked, only by a bigger one", () => {
    const box = page(`<input type="checkbox" />`) as HTMLInputElement;
    answer(true);
    install();
    settle(25_000);
    useMascotStore.setState({ acting: "cheer" });
    box.click();
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([]);
    useMascotStore.setState({ acting: "weigh", reactionQueue: [] });
    box.click();
    box.click();
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([expect.objectContaining({ on: "tick", el: box })]);
    useMascotStore.setState({ acting: null });
  });

  it("sends nobody right after a friend was here", () => {
    const button = page(`<button>Start</button>`);
    answer(true);
    install();
    settle(25_000);
    noteVisit();
    const click = () => {
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      vi.advanceTimersByTime(500);
    };
    click();
    expect(answers()).toEqual([]);
    settle(151_000);
    click();
    expect(answers()).toHaveLength(1);
  });

  it("leaves them be in the first moments of a visit, and while they write", () => {
    const button = page(`<button>Start</button><input type="text" />`);
    const field = button.nextElementSibling as HTMLInputElement;
    answer(true);
    install();
    settle(5000);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([]);
    settle(20_000);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "b" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    field.focus();
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([]);
    field.blur();
    settle(9000);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    field.focus();
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([expect.objectContaining({ on: "focus", el: field })]);
  });

  it("doesn't look again at once where there was no room, and his own answers aren't held up", () => {
    const button = page(`<button>Start</button>`);
    answer(false);
    install();
    settle(25_000);
    const click = () => {
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      vi.advanceTimersByTime(500);
    };
    click();
    click();
    expect(answers()).toHaveLength(1);
    settle(MISSED_MS);
    click();
    expect(answers()).toHaveLength(2);
  });

  it("does without them when their code doesn't come", () => {
    let instead = 0;
    const call = { otherwise: () => void (instead += 1) };
    expect(callOuting(call)).toBe(true);
    vi.advanceTimersByTime(7000);
    expect(instead).toBe(1);
    expect(callOuting(call)).toBe(false);
    expect(mayAnswer()).toBe(true);
    // It came after all, with the connection.
    answer(true);
    expect(callOuting(call)).toBe(true);
  });

  it("never with Quiet or motion reduced", () => {
    const button = page(`<button>Start</button>`);
    answer(true);
    level("quiet");
    install();
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([]);
    dispose();
    level("lively");
    install(true);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(answers()).toEqual([]);
  });

  it("keeps its distance, by how lively they want him", () => {
    answer(true);
    const t = Date.now();
    noteOuting(false, t);
    level("lively");
    expect(mayAnswer(t + 59_000)).toBe(false);
    expect(mayAnswer(t + 61_000)).toBe(true);
    level("balanced");
    expect(mayAnswer(t + 61_000)).toBe(false);
    expect(mayAnswer(t + 151_000)).toBe(true);
    level("quiet");
    expect(mayAnswer(t + 1e9)).toBe(false);
  });

  it("has nobody drop in while he's out, and lets them once he's back", () => {
    answer(true);
    vi.stubGlobal("navigator", { ...navigator, connection: undefined });
    expect(mayDropIn({ reducedMotion: false, gap: 0 })).toBe(true);
    noteOuting(true);
    expect(mayDropIn({ reducedMotion: false, gap: 0 })).toBe(false);
    noteOuting(false);
    expect(mayDropIn({ reducedMotion: false, gap: 0 })).toBe(true);
  });

  it("spends most quiet moments out on the page, and falls back on a friend, then on himself", () => {
    const visits: unknown[] = [];
    mountCompany({ call: (c) => (visits.push(c), false), onStage: () => null, ready: () => true });
    answer(false);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    install();
    for (let i = 0; i < 12; i++) {
      vi.advanceTimersByTime(5000);
      window.dispatchEvent(new Event("pointermove"));
    }
    useMascotStore.setState({ reactionQueue: [] });
    settle(32_000);
    expect(calls).toHaveLength(1);
    expect(calls[0].on).toBeUndefined();
    expect(visits).toHaveLength(1);
  });
});
