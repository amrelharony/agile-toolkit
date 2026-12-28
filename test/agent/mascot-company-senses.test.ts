/**
 * When Amr's friends are asked in (engine/senses.ts, with the real idle ladder and the real
 * director): a quiet moment they can't come to is still his, and nothing of theirs is
 * fetched where nobody would come to show it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/agent/mascot/context/weather", async (real) => ({
  ...(await real<typeof import("@/lib/agent/mascot/context/weather")>()),
  fetchVisitorWeather: () => Promise.resolve(null),
}));

import { installSenses } from "@/components/agent/mascot/engine/senses";
import {
  __resetCompanyForTests,
  companyNeeded,
  mountCompany,
  onCompanyNeeded,
  type CompanyCall,
} from "@/components/agent/mascot/engine/company/gate";
import { __resetOutingForTests, mountOuting } from "@/components/agent/mascot/engine/outing/gate";
import { AWAY_MS } from "@/components/agent/mascot/engine/interactions/page";
import { caughtToday, meet } from "@/lib/agent/mascot/mind";
import { useMascotStore } from "@/lib/agent/mascot/store";

const line = (connection: object | undefined) =>
  Object.defineProperty(navigator, "connection", { value: connection, configurable: true });

let dispose = () => {};
let calls: CompanyCall[] = [];
let wanted: string[] = [];
const played: string[] = [];
let unsubscribe = () => {};

let here: "visit" | null = null;
function company(answer: (c: CompanyCall) => boolean) {
  mountCompany({
    call: (c) => {
      calls.push(c);
      return answer(c);
    },
    onStage: () => here,
    ready: (scene) => {
      wanted.push(scene);
      return true;
    },
  });
}
const install = (reducedMotion = false) => {
  dispose = installSenses({ reducedMotion, figure: () => null, want: () => {} });
};
const hide = (hidden: boolean) => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
  document.dispatchEvent(new Event("visibilitychange"));
};
/** A minute with the visitor here (his greetings are over by then), and a stretch without. */
const idle = (ms: number) => {
  for (let i = 0; i < 12; i++) {
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new Event("pointermove"));
  }
  useMascotStore.setState({ reactionQueue: [] });
  played.length = 0;
  // What he starts is over by the time the next thing is asked.
  for (let t = 0; t < ms; t += 1000) {
    vi.advanceTimersByTime(1000);
    useMascotStore.setState({ reactionQueue: [] });
  }
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 14) });
  // Even dice: about once in a hundred he taps his heel just before the quiet moment, and it passes.
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("pointer: fine"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  __resetCompanyForTests();
  // Out on the page there's room for nobody: the moment is his friends'.
  __resetOutingForTests();
  mountOuting({ call: () => false, out: () => false, back: () => {} });
  useMascotStore.getState().reset();
  useMascotStore.getState().setReady(true);
  calls = [];
  wanted = [];
  here = null;
  played.length = 0;
  unsubscribe = useMascotStore.subscribe((s) => {
    for (const r of s.reactionQueue) if (played[played.length - 1] !== r) played.push(r);
  });
  (["fox", "zombie", "duck"] as const).forEach((id) => meet(id));
});
afterEach(() => {
  dispose();
  unsubscribe();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "connection");
  __resetCompanyForTests();
  useMascotStore.getState().reset();
});

describe("a quiet moment", () => {
  it("is his own when nobody can come after all", () => {
    company(() => false);
    install();
    idle(32_000);
    expect(calls).toHaveLength(1);
    expect(played.filter((r) => r.startsWith("scene:"))).toHaveLength(1);
  });

  it("is theirs when they're coming", () => {
    company(() => true);
    install();
    idle(32_000);
    expect(calls).toHaveLength(1);
    expect(played).toEqual([]);
  });

  it("is his own when it turns out nobody can, once their code is here", () => {
    install();
    const come = onCompanyNeeded(() => void setTimeout(() => company(() => false), 800));
    idle(32_000);
    come();
    expect(calls).toHaveLength(1);
    expect(played.filter((r) => r.startsWith("scene:"))).toHaveLength(1);
  });

  it("sends for none of the album's sheets over a line that counts its bytes", () => {
    const fetched = (connection: object | undefined) => {
      line(connection);
      const packs: string[] = [];
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      company(() => false);
      dispose = installSenses({
        reducedMotion: false,
        figure: () => null,
        want: (p) => void packs.push(...p),
      });
      idle(32_000);
      dispose();
      return packs.filter((p) => /^a\d{3}$/.test(p));
    };
    expect(fetched({ saveData: true })).toEqual([]);
    expect(fetched({ effectiveType: "3g" })).toEqual([]);
    expect(fetched(undefined)).not.toEqual([]);
  });
});

describe("with a friend here", () => {
  it("has eyes for them: his small answers to the page wait, its news doesn't", () => {
    here = "visit";
    company(() => true);
    install();
    played.length = 0;
    const box = document.body.appendChild(document.createElement("input"));
    box.type = "checkbox";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    document.documentElement.dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(1000);
    expect(useMascotStore.getState().holds).toEqual([]);
    document.documentElement.dispatchEvent(new MouseEvent("mouseenter"));
    expect(played).toEqual([]);
    window.dispatchEvent(new Event("offline"));
    expect(played).toEqual(["offline"]);
    box.remove();
  });
});

describe("away and back", () => {
  it("has them caught at it once a day, and a day they couldn't come doesn't count", () => {
    let room = false;
    company(() => room);
    install();
    const away = () => {
      hide(true);
      vi.advanceTimersByTime(AWAY_MS + 1000);
      hide(false);
      vi.advanceTimersByTime(1000);
    };
    away();
    expect(calls).toEqual([{ scene: "busy" }]);
    expect(caughtToday()).toBe(false);
    room = true;
    away();
    expect(calls).toHaveLength(2);
    expect(caughtToday()).toBe(true);
    away();
    expect(calls).toHaveLength(2);
  });

  it.each([
    ["Data Saver", { saveData: true }, false],
    ["a slow line", { effectiveType: "3g" }, false],
    ["less motion", undefined, true],
  ])("fetches nothing of theirs with %s: nobody would come to show it", (_why, c, reduced) => {
    line(c);
    install(reduced);
    hide(true);
    expect(companyNeeded()).toBe(false);
    company(() => true);
    hide(false);
    hide(true);
    useMascotStore.getState().setHold("sleeping", true);
    vi.advanceTimersByTime(20_000);
    expect(wanted).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("fetches them otherwise", () => {
    install();
    hide(true);
    expect(companyNeeded()).toBe(true);
    company(() => true);
    expect(wanted).toEqual(["busy"]);
  });
});
