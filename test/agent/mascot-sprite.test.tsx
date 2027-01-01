import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { SCENES, sceneReaction } from "@/components/agent/mascot/engine/scenes";
import { ROAMING } from "@/components/agent/mascot/engine/album-clips";
import { putAtHome } from "@/components/agent/mascot/engine/at-home";
import { ACT_CLIPS } from "@/components/agent/mascot/engine/clips";
import { takePuppet } from "@/components/agent/mascot/engine/company/puppet";
import MascotSprite, { auraFilter } from "@/components/agent/mascot/mascot-sprite";
import styles from "@/components/agent/mascot/mascot-assistant.module.css";
import { FX_FADE_MS } from "@/components/agent/mascot/mascot-fx";
import {
  chooseShot,
  lookCell,
  lookIndex,
  reactionSeconds,
  POSES,
  SHEET,
  type ShotInput,
} from "@/components/agent/mascot/engine/sprite-poses";
import { MOOD_SPEED, moodFor } from "@/components/agent/mascot/engine/mood";
import { useMascotStore, type MascotReaction } from "@/lib/agent/mascot/store";

const CALM: ShotInput = {
  drag: null,
  reaction: null,
  micro: null,
  talking: false,
  look: null,
  reducedMotion: false,
  speed: 1,
};

describe("the sheet's layout", () => {
  it("matches the pack's rows and frame counts", () => {
    const rows = Object.values(POSES).map((p) => [p.row, p.frames]);
    expect(rows).toEqual([
      [0, 6],
      [1, 8],
      [2, 8],
      [3, 4],
      [4, 5],
      [5, 8],
      [6, 6],
      [7, 6],
      [8, 6],
    ]);
    expect(SHEET).toEqual({ columns: 8, rows: 11, cellW: 192, cellH: 208 });
  });
});

describe("pose mapping", () => {
  const POSE_FOR: [MascotReaction, keyof typeof POSES][] = [
    ["wave", "waving"],
    ["excited", "jumping"],
    ["dance", "jumping"],
    ["confused", "failed"],
    ["headShake", "failed"],
    ["listening", "waiting"],
    ["thinking", "running"],
    ["talking", "review"],
    ["nod", "review"],
  ];

  it.each(POSE_FOR)("%s plays %s", (reaction, pose) => {
    const shot = chooseShot({ ...CALM, reaction });
    expect(shot.row).toBe(POSES[pose].row);
    expect(shot.frames).toBe(POSES[pose].frames);
    expect(shot.anim).toBe("frames");
  });

  it("is idle when nothing is going on", () => {
    expect(chooseShot(CALM)).toMatchObject({ row: 0, anim: "idle", frames: 6 });
  });

  it("holds the review pose while talking", () => {
    expect(chooseShot({ ...CALM, talking: true }).row).toBe(POSES.review.row);
  });

  it("runs the way he's dragged, over any reaction, until the dangle has loaded", () => {
    expect(chooseShot({ ...CALM, drag: { vx: -300, at: 0 }, reaction: "wave" }).row).toBe(
      POSES["running-left"].row
    );
    expect(chooseShot({ ...CALM, drag: { vx: 300, at: 0 } }).row).toBe(POSES["running-right"].row);
  });

  it("gives a reaction time for whole loops", () => {
    expect(reactionSeconds("wave")).toBeCloseTo(2);
    expect(reactionSeconds("confused")).toBeCloseTo(8 / 6);
    // A livelier mood plays faster.
    expect(reactionSeconds("wave", 2)).toBeCloseTo(1);
  });

  it("turns spin and wiggle into their own animations", () => {
    expect(chooseShot({ ...CALM, reaction: "spin" }).anim).toBe("spin");
    expect(chooseShot({ ...CALM, reaction: "wiggle" }).anim).toBe("wiggle");
  });

  it("restarts the loop when the mood's speed changes the timing", () => {
    expect(chooseShot({ ...CALM, speed: 1.3 }).seconds).toBeLessThan(chooseShot(CALM).seconds);
  });
});

describe("cursor tracking", () => {
  it("numbers the 16 directions clockwise from up", () => {
    expect(lookIndex(0, -200)).toBe(0);
    expect(lookIndex(200, -200)).toBe(2);
    expect(lookIndex(200, 0)).toBe(4);
    expect(lookIndex(0, 200)).toBe(8);
    expect(lookIndex(-200, 0)).toBe(12);
    expect(lookIndex(-200, -200)).toBe(14);
    // Just left of straight up rounds back to 0, not 16.
    expect(lookIndex(-1, -200)).toBe(0);
  });

  it("faces the viewer when the cursor is on top of him", () => {
    expect(lookIndex(5, 5)).toBeNull();
  });

  it("maps a direction onto the two look rows", () => {
    expect(lookCell(0)).toEqual({ row: 9, col: 0 });
    expect(lookCell(7)).toEqual({ row: 9, col: 7 });
    expect(lookCell(8)).toEqual({ row: 10, col: 0 });
    expect(lookCell(15)).toEqual({ row: 10, col: 7 });
  });

  it("looks only when he has nothing else to do", () => {
    expect(chooseShot({ ...CALM, look: 4 })).toMatchObject({ row: 9, col: 4, anim: "none" });
    expect(chooseShot({ ...CALM, look: 4, talking: true }).row).toBe(POSES.review.row);
    expect(chooseShot({ ...CALM, look: 4, reaction: "wave" }).row).toBe(POSES.waving.row);
  });
});

describe("reduced motion", () => {
  const STILL: ShotInput = { ...CALM, reducedMotion: true };

  it("shows a still frame for every state", () => {
    expect(chooseShot(STILL).anim).toBe("none");
    expect(chooseShot({ ...STILL, reaction: "wave" })).toMatchObject({
      anim: "none",
      row: POSES.waving.row,
      col: POSES.waving.still,
    });
    expect(chooseShot({ ...STILL, reaction: "spin" })).toMatchObject({ anim: "none", row: 0 });
    expect(chooseShot({ ...STILL, reaction: "wiggle" })).toMatchObject({ anim: "none", row: 0 });
    expect(chooseShot({ ...STILL, drag: { vx: -1, at: 0 } }).anim).toBe("none");
    expect(chooseShot({ ...STILL, talking: true }).anim).toBe("none");
  });

  it("doesn't track the cursor", () => {
    expect(chooseShot({ ...STILL, look: 4 }).row).toBe(0);
  });
});

describe("mood", () => {
  it("speeds him up when the mood is lively and slows him when it's calm", () => {
    expect(MOOD_SPEED[moodFor(0.8, 0.8)]).toBeGreaterThan(1);
    expect(MOOD_SPEED[moodFor(0.5, 0.2)]).toBeLessThan(1);
    expect(moodFor(0.5, 0.5)).toBe("neutral");
  });
});

/** An Image that loads (or fails) when told to. */
function stubImage() {
  const made: { onload: (() => void) | null; onerror: (() => void) | null; src: string }[] = [];
  vi.stubGlobal(
    "Image",
    class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = "";
      constructor() {
        made.push(this);
      }
    }
  );
  return made;
}

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe("<MascotSprite />", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useMascotStore.getState().reset();
    stubReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useMascotStore.getState().reset();
  });

  const shotOf = (c: HTMLElement) =>
    c.querySelector<HTMLElement>("[data-amr-shot]")!.dataset.amrShot;

  it("shows a small first frame on untouched pages and wakes on a tap", () => {
    vi.stubGlobal("navigator", { ...navigator, userActivation: { hasBeenActive: false } });
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    expect(images[0].src).toBe("");
    expect(images[1].src).toContain("/mascot/amr-faces.");
    act(() => images[1].onload?.());
    expect(useMascotStore.getState().ready).toBe(true);
    expect(container.innerHTML).not.toContain("/mascot/amr.");
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(images[0].src).toBe("");
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    expect(images[0].src).toContain("/mascot/amr.");
    act(() => images[0].onload?.());
    expect(container.innerHTML).toContain("/mascot/amr.");
  });

  it("keeps the small still frame until input when motion is reduced", () => {
    stubReducedMotion(true);
    vi.stubGlobal("navigator", { ...navigator, userActivation: { hasBeenActive: false } });
    const images = stubImage();
    render(<MascotSprite />);
    act(() => images[1].onload?.());
    act(() => {
      vi.advanceTimersByTime(30000);
    });
    expect(useMascotStore.getState().ready).toBe(true);
    expect(images[0].src).toBe("");
    act(() => {
      window.dispatchEvent(new Event("keydown"));
    });
    expect(images[0].src).toContain("/mascot/amr.");
  });

  it("calls setReady once the sheet loads, and clears it on unmount", () => {
    const images = stubImage();
    const { unmount } = render(<MascotSprite />);
    expect(images[0].src).toMatch(/\/mascot\/amr\.[0-9a-f]{8}\.webp$/);
    expect(useMascotStore.getState().ready).toBe(false);
    act(() => images[0].onload?.());
    expect(useMascotStore.getState().ready).toBe(true);
    unmount();
    expect(useMascotStore.getState().ready).toBe(false);
  });

  it("reports a sheet that can't load and stays not ready", () => {
    const images = stubImage();
    const onLoadError = vi.fn();
    render(<MascotSprite onLoadError={onLoadError} />);
    act(() => images[0].onerror?.());
    expect(onLoadError).toHaveBeenCalledTimes(1);
    expect(useMascotStore.getState().ready).toBe(false);
  });

  it("plays queued reactions one at a time, then settles back to idle", () => {
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    act(() => images[0].onload?.());
    expect(shotOf(container)).toMatch(/^idle/);

    act(() => {
      useMascotStore.getState().queueReaction("wave");
      useMascotStore.getState().queueReaction("nod");
    });
    expect(shotOf(container)).toMatch(/^waving/);
    expect(useMascotStore.getState().reactionQueue).toEqual(["nod"]);

    act(() => {
      vi.advanceTimersByTime(reactionSeconds("wave") * 1000 + 1);
    });
    expect(shotOf(container)).toMatch(/^review/);

    act(() => {
      vi.advanceTimersByTime(reactionSeconds("nod") * 1000 + 1);
    });
    expect(shotOf(container)).toMatch(/^idle/);
    expect(useMascotStore.getState().reactionQueue).toEqual([]);
  });

  it("follows the talking flag and the drag direction (before the packs load)", () => {
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    act(() => images[0].onload?.());

    act(() => useMascotStore.getState().setTalking(true));
    expect(shotOf(container)).toMatch(/^review/);
    act(() => useMascotStore.getState().setDrag(-400));
    expect(shotOf(container)).toMatch(/^running-left/);
    act(() => useMascotStore.getState().setDrag(null));
    act(() => useMascotStore.getState().setTalking(false));
    expect(shotOf(container)).toMatch(/^idle/);
  });

  it("looks at the cursor", () => {
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    act(() => images[0].onload?.());
    act(() => {
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: 500, clientY: 0 }));
    });
    // jsdom's box sits at the origin, so this cursor is to his right.
    expect(shotOf(container)).toBe("look-4");
  });

  it("is a still frame under reduced motion, draining the queue without tracking", () => {
    stubReducedMotion(true);
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    act(() => images[0].onload?.());
    expect(shotOf(container)).toBe("idle");
    expect(container.querySelector("[style*='--frames: 1']")).not.toBeNull();

    act(() => {
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: 500, clientY: 0 }));
    });
    expect(shotOf(container)).toBe("idle");

    act(() => useMascotStore.getState().queueReaction("wave"));
    expect(shotOf(container)).toBe("waving");
    expect(useMascotStore.getState().reactionQueue).toEqual([]);
  });

  it("looks where the phone tips without rotating the launcher", () => {
    // A touch screen that would send its tilt without asking.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("pointer: coarse"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal("DeviceOrientationEvent", class {});
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    act(() => images[0].onload?.());
    const lean = container.querySelector<HTMLElement>("[data-amr-lean]")!;
    expect(lean.style.transformOrigin).toMatch(/^50% 97\./); // his floor row
    expect(lean.style.transform).toBe("");

    const tilt = () => {
      for (const gamma of [0, 12, 12, 12, 12]) {
        window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: 0, gamma }));
        vi.advanceTimersByTime(34);
      }
    };
    act(tilt);
    expect(lean.style.transform).toBe("");
    act(() => useMascotStore.getState().setFeelPhone(true));
    act(() => {
      for (let i = 0; i < 30; i++) {
        window.dispatchEvent(
          Object.assign(new Event("deviceorientation"), { beta: 0, gamma: i === 0 ? 0 : 12 })
        );
        vi.advanceTimersByTime(34);
      }
    });
    expect(lean.style.transform).toBe("");
    expect(shotOf(container)).toBe("look-4");
    expect(
      container.querySelector<HTMLElement>("[data-amr-shot]")!.style.getPropertyValue("--amr-roll")
    ).toMatch(/^(9|10|11)deg$/);
    act(() => {
      useMascotStore.getState().setFeelPhone(false);
      vi.advanceTimersByTime(1200);
      tilt();
    });
    expect(lean.style.transform).toBe("");
  });

  // A busy phone or a throttled tab hands him 100 ms+ frames. The squash used
  // to grow x1.64 a frame then (scale(-1.5e7, 3.0e7) was seen in the browser).
  it.each([
    ["100 ms apart", [100]],
    ["100-250 ms apart", [100, 250]],
  ])("keeps his size through a squash when frames come %s", (_, gaps) => {
    let clock = 0;
    let frames = 0;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const gap = gaps[frames++ % gaps.length];
      return setTimeout(() => cb((clock += gap)), gap);
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
    const images = stubImage();
    const { container, unmount } = render(<MascotSprite />);
    try {
      act(() => images[0].onload?.());
      const body = container.querySelector<HTMLElement>(`.${styles.body}`)!;
      const scaleOf = () => {
        const m = /scale\(([^,]+), ([^)]+)\)/.exec(body.style.transform);
        return m ? [Number(m[1]), Number(m[2])] : [1, 1];
      };

      let squashed = false;
      for (const r of ["land", "wave", "land"] as const) {
        act(() => useMascotStore.getState().queueReaction(r));
        for (let i = 0; i < 20; i++) {
          act(() => {
            vi.advanceTimersByTime(100);
          });
          for (const v of scaleOf()) {
            if (v !== 1) squashed = true;
            expect(v).toBeGreaterThan(0.5);
            expect(v).toBeLessThan(1.5);
          }
        }
      }
      expect(squashed).toBe(true);
    } finally {
      // Unmount while the frame stubs (setTimeouts) are still in place.
      unmount();
    }
  });

  it("shows the aura only when one is set, as a hard 2px offset marked data-amr-aura", () => {
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    act(() => images[0].onload?.());
    const body = container.querySelector<HTMLElement>("[data-amr-lean] > div")!;
    expect(body.style.filter).toBe("");
    expect(body).not.toHaveAttribute("data-amr-aura");
    act(() => useMascotStore.getState().setAuraColor("#ff8800"));
    expect(body.style.filter).toBe("drop-shadow(2px 2px 0 #ff8800)");
    // High contrast's off switch (mascot-assistant.module.css) finds it by this.
    expect(body).toHaveAttribute("data-amr-aura");
    expect(body.className).toContain(styles.swing);
    act(() => useMascotStore.getState().setAuraColor(null));
    expect(body.style.filter).toBe("");
    expect(body).not.toHaveAttribute("data-amr-aura");
  });

  it("paints a brand hex aura in its theme token, and a token as it is", () => {
    const images = stubImage();
    const { container } = render(<MascotSprite />);
    act(() => images[0].onload?.());
    const body = container.querySelector<HTMLElement>("[data-amr-lean] > div")!;
    act(() => useMascotStore.getState().setAuraColor("#22c55e"));
    expect(body.style.filter).toBe("drop-shadow(2px 2px 0 var(--success))");
    act(() => useMascotStore.getState().setAuraColor("var(--accent3)"));
    expect(body.style.filter).toBe("drop-shadow(2px 2px 0 var(--accent3))");
  });
});

describe("auraFilter", () => {
  it("is a hard offset with no blur, never a glow", () => {
    for (const c of ["#ff8800", "#00ff88", "var(--danger)"]) {
      const f = auraFilter(c);
      expect(f).toMatch(/^drop-shadow\(2px 2px 0 \S/);
      expect(f).not.toMatch(/blur|0 0 \d+px/);
    }
  });

  it("maps the brand hexes onto their theme tokens", () => {
    expect(auraFilter("#00FF88")).toBe("drop-shadow(2px 2px 0 var(--neon-green))");
    expect(auraFilter("#ef4444")).toBe("drop-shadow(2px 2px 0 var(--danger))");
    expect(auraFilter("#123456")).toBe("drop-shadow(2px 2px 0 #123456)");
  });
});

/** Scenes in which he leaves his spot by himself. */
const roams = (r: MascotReaction) =>
  ROAMING.has(r.slice("scene:".length)) || /^scene:(travel|arrive)\./.test(r);

describe("<MascotSprite /> with the packs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useMascotStore.getState().reset();
    stubReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useMascotStore.getState().reset();
  });

  const shotOf = (c: HTMLElement) =>
    c.querySelector<HTMLElement>("[data-amr-shot]")!.dataset.amrShot;
  const clipLayer = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-amr-clip]")!;

  /** Mount, load the sheet, let the idle prefetch ask for the core packs and load them. */
  function mountLoaded(moveRef?: { current: HTMLElement }) {
    const images = stubImage();
    const utils = render(<MascotSprite moveRef={moveRef} />);
    act(() => images[0].onload?.());
    act(() => {
      vi.advanceTimersByTime(400);
    });
    const packs = images.slice(1);
    act(() => packs.forEach((img) => img.onload?.()));
    return { ...utils, images };
  }

  it("does not roll or slide the launcher on tilt across reactions, fallback poses or scenes", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("pointer: coarse"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal("DeviceOrientationEvent", class {});
    const button = { current: document.createElement("button") };
    const { container, images } = mountLoaded(button);
    const anchor = container.querySelector<HTMLElement>("[data-amr-lean]")!;
    const swing = anchor.firstElementChild as HTMLElement;
    const body = swing.firstElementChild as HTMLElement;
    const tilt = (gamma: number) => {
      window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: 0, gamma }));
      vi.advanceTimersByTime(46);
    };
    const fixed = (name: string) => {
      expect(button.current.style.translate, name).toBe("");
      expect(anchor.style.transform, name).toBe("");
      expect(swing.style.transform, name).toBe("");
      expect(body.style.transform, name).not.toMatch(/rotate|translate/);
    };
    let next = images.length;
    act(() => {
      useMascotStore.getState().setFeelPhone(true);
      tilt(0);
      tilt(24);
    });
    fixed("idle");
    const actions: MascotReaction[] = [
      "spin",
      "wiggle",
      "wave",
      "nod",
      "confused",
      ...(Object.keys(ACT_CLIPS) as MascotReaction[]),
      ...Object.keys(SCENES).map(sceneReaction),
    ];
    for (const action of actions) {
      // His walks, and trips to an edge, are his own doing (engine/album-clips.ts ROAMING).
      if (action === "stroll" || roams(action)) continue;
      act(() => {
        useMascotStore.getState().playNow(action);
        tilt(-21);
      });
      fixed(action);
      act(() => {
        for (; next < images.length; next++) images[next].onload?.();
        tilt(22);
      });
      fixed(action);
    }
  }, 30000);

  it("plays the illustrated sweep only after opting in, yielding to scrolling", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("pointer: coarse"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal("DeviceMotionEvent", class {});
    const { container, images } = mountLoaded();
    const sweep = () => {
      for (let i = 0; i < 25; i++) {
        window.dispatchEvent(
          Object.assign(new Event("devicemotion"), {
            rotationRate: { alpha: 0, beta: 0, gamma: -90 },
          })
        );
        vi.advanceTimersByTime(22);
      }
    };
    act(sweep);
    expect(container.querySelector("[data-amr-gyro]")).toBeNull();
    const first = images.length;
    act(() => useMascotStore.getState().setFeelPhone(true));
    act(() => images.slice(first).forEach((i) => i.onload?.()));
    act(sweep);
    expect(shotOf(container)).toBe("clip:gyro-sweep-left");
    expect(container.querySelector('[data-amr-gyro="sweep-left"]')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new Event("scroll"));
      vi.advanceTimersByTime(85);
    });
    expect(container.querySelector("[data-amr-gyro]")).toBeNull();
  });

  it("fetches the core packs once the page is idle", () => {
    const { images } = mountLoaded();
    const srcs = images.slice(1).map((i) => i.src);
    expect(srcs.some((s) => /\/mascot\/amr-touch\.[0-9a-f]{8}\.webp$/.test(s))).toBe(true);
    expect(srcs.some((s) => /amr-faces\./.test(s))).toBe(true);
    expect(srcs.some((s) => /amr-lifted\./.test(s))).toBe(true);
  });

  it("sends for the answers to a double tap with the first tap on him, not with any other", () => {
    const { images } = mountLoaded();
    const asked = () => images.filter((i) => /amr-a0(88|92)[.@]/.test(i.src)).length;
    const hit = document.createElement("span");
    hit.setAttribute("data-mascot-hit", "");
    document.body.append(hit);
    act(() => void document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    expect(asked()).toBe(0);
    act(() => void hit.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    expect(asked()).toBe(2);
    hit.remove();
  });

  /** Mounted with his button, a scene's sheets in as they're asked for. */
  function acting(play: () => void) {
    const button = { current: document.createElement("button") };
    const { container, images, unmount } = mountLoaded(button);
    let next = images.length;
    const load = () =>
      act(() => {
        for (; next < images.length; next++) images[next].onload?.();
      });
    act(play);
    load();
    const run = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    return { container, button: button.current, run, unmount };
  }
  const moveBy = () =>
    act(() => void window.dispatchEvent(new MouseEvent("mousemove", { clientX: 60, clientY: 40 })));

  it("finishes a walk the visitor asked for though the cursor is still by him", () => {
    const { container, run } = acting(() => useMascotStore.getState().playNow("scene:a003"));
    run(900);
    expect(shotOf(container)).toMatch(/^clip:scene:a003/);
    moveBy();
    expect(shotOf(container)).toMatch(/^clip:scene:a003/);
  });

  it("stays under a press on him out on his walk, and comes home for one elsewhere", () => {
    const { container, run } = acting(() => useMascotStore.getState().playNow("scene:a003"));
    const hit = document.body.appendChild(document.createElement("span"));
    hit.setAttribute("data-mascot-hit", "");
    const press = (el: Element) =>
      act(() => void el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    run(900);
    press(hit);
    run(100);
    expect(shotOf(container)).toMatch(/^clip:scene:a003/);
    press(document.body);
    expect(shotOf(container)).not.toMatch(/^clip:scene:a003/);
    hit.remove();
  });

  it("puts the walk's distance away when something else moves his button", () => {
    const { button, run } = acting(() => useMascotStore.getState().playNow("scene:a003"));
    run(1800);
    expect(Math.abs(parseFloat(button.style.translate))).toBeGreaterThan(20);
    act(() => putAtHome());
    expect(button.style.translate).toBe("");
    run(400);
    expect(button.style.translate).toBe("");
  });

  it("isn't startled by a quick hand with a friend beside him: it's after them", () => {
    const flick = () => {
      for (const [x, t] of [
        [500, 16],
        [60, 16],
      ]) {
        act(() => void vi.advanceTimersByTime(t));
        act(
          () => void window.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: 40 }))
        );
      }
    };
    const { container, run } = acting(() => {});
    const release = takePuppet(() => ({ f: "a001.1", x: 0 }));
    flick();
    expect(shotOf(container)).not.toMatch(/startle/);
    expect(useMascotStore.getState().acting).toBeNull();
    act(() => release());
    run(1000);
    flick();
    expect(useMascotStore.getState().acting).toBe("startle");
  });

  it("comes home from a walk of his own when a cursor needs the room", () => {
    const { container, run } = acting(() => useMascotStore.getState().queueReaction("scene:a003"));
    run(900);
    expect(shotOf(container)).toMatch(/^clip:scene:a003/);
    moveBy();
    expect(shotOf(container)).not.toMatch(/^clip:scene:a003/);
  });

  it("ducks all the way under the screen from where he has stepped up to", () => {
    const depth = (lift: number) => {
      useMascotStore.getState().reset();
      const { button, run, unmount } = acting(() => {
        useMascotStore.getState().setPlacement({ side: "right", edge: "bottom" }, lift);
        useMascotStore.getState().playNow("scene:a150");
      });
      let lowest = 0;
      for (let i = 0; i < 40; i++) {
        run(50);
        lowest = Math.max(
          lowest,
          Number(/ calc\(([\d.]+)px/.exec(button.style.translate)?.[1]) || 0
        );
      }
      unmount();
      return lowest;
    };
    const plain = depth(0);
    expect(plain).toBeGreaterThan(100);
    expect(depth(48)).toBeCloseTo(plain + 48, 0);
  });

  it("plays a reaction's clip from its pack, painted on the clip layer", () => {
    const { container } = mountLoaded();
    act(() => useMascotStore.getState().playNow("poke"));
    expect(shotOf(container)).toBe("clip:poke");
    const layer = clipLayer(container);
    expect(layer.style.visibility).toBe("");
    expect(layer.style.backgroundImage).toMatch(/amr-touch\./);
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(shotOf(container)).toMatch(/^idle/);
    expect(clipLayer(container).style.visibility).toBe("hidden");
  });

  it("stands the clip layer on his floor, as tall as the cell it paints", () => {
    const { container } = mountLoaded();
    // A pack's cell has 16 rows of headroom over the live sheet's 208: 143 → 154 px.
    act(() => useMascotStore.getState().playNow("poke"));
    const layer = clipLayer(container);
    expect(layer.style.height).toBe("154px");
    expect(layer.style.backgroundSize).toBe("1056px 154px");
    // A clip of live-sheet cells paints them at the sheet's own height.
    act(() => useMascotStore.getState().playNow("thumbsUp"));
    expect(shotOf(container)).toBe("clip:thumbsUp");
    expect(layer.style.height).toBe("143px");
    expect(layer.style.backgroundSize).toBe("1056px 1573px");
    expect(layer.style.backgroundPosition).toBe("-660px -1144px");
    act(() => {
      vi.advanceTimersByTime(160);
    });
    expect(layer.style.backgroundPosition).toBe("-528px -1144px");
  });

  it("stops thinking as soon as Amr starts replying", () => {
    const { container } = mountLoaded();
    act(() => useMascotStore.getState().playNow("thinking"));
    expect(shotOf(container)).toMatch(/^running/);
    act(() => useMascotStore.getState().setTalking(true));
    expect(shotOf(container)).not.toMatch(/^running/);
  });

  it.each(["cosy", "rain", "snow", "wind"])(
    "keeps the %s scene's shoes stationary as the head follows tilt",
    (pack) => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query.includes("pointer: coarse"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      vi.stubGlobal("DeviceOrientationEvent", class {});
      const { container, images } = mountLoaded();
      const canvas = container.querySelector<HTMLCanvasElement>("canvas")!;
      const matrices: number[][] = [];
      const context = {
        canvas,
        resetTransform() {},
        clearRect() {},
        drawImage() {},
        setTransform(...m: number[]) {
          matrices.push(m);
        },
      };
      Object.defineProperty(canvas, "getContext", { value: () => context });
      act(() => useMascotStore.getState().setFeelPhone(true));
      act(() => useMascotStore.getState().playNow(`scene:${pack}`));
      const art = images.find((img) => img.src.includes("amr-" + pack + "."))!;
      Object.assign(art, { naturalWidth: 1536 });
      act(() => art.onload?.());
      const tilt = (angle: number) => {
        act(() => {
          for (let i = 0; i < 10; i++) {
            window.dispatchEvent(
              Object.assign(new Event("deviceorientation"), { beta: 0, gamma: angle })
            );
            vi.advanceTimersByTime(35);
          }
        });
      };
      tilt(0);
      expect(canvas.dataset.amrWeather).toBe(pack);
      const floor = matrices.at(-1);
      const count = matrices.length;
      matrices.length = 0;
      tilt(22);
      expect(matrices.length).toBeGreaterThan(0);
      expect(count).toBeGreaterThan(0);
      expect(matrices.at(-1)).toEqual(floor);
      expect(matrices.some((m) => m[1] < -0.1)).toBe(true);
      expect(container.querySelector<HTMLElement>("[data-amr-lean]")!.style.transform).toBe("");
      matrices.length = 0;
      tilt(-22);
      expect(matrices.some((m) => m[1] > 0.1)).toBe(true);
      expect(matrices.at(-1)).toEqual(floor);
      act(() => {
        useMascotStore.getState().setFeelPhone(false);
        vi.advanceTimersByTime(100);
      });
      expect(canvas.dataset.amrWeather).toBeUndefined();
      expect(canvas.hidden).toBe(true);
    }
  );

  it("sets the air around him for a weather scene, behind him, and clears it after", () => {
    const { container, images } = mountLoaded();
    act(() => useMascotStore.getState().playNow("scene:rain"));
    act(() => images.find((i) => /amr-rain\./.test(i.src))?.onload?.());
    expect(shotOf(container)).toBe("clip:scene:rain");
    const fx = container.querySelector<HTMLElement>("[data-amr-fx]")!;
    expect(fx.dataset.amrFx).toBe("rain");
    expect(fx.children).toHaveLength(14);
    // Before the figure in his box, so it's drawn behind him.
    expect(fx.nextElementSibling?.contains(clipLayer(container))).toBe(true);
    act(() => {
      vi.advanceTimersByTime(reactionSeconds("scene:rain") * 1000 + 100);
    });
    expect(shotOf(container)).toMatch(/^idle/);
    expect(container.querySelector("[data-amr-fx]")).not.toBeNull(); // clearing
    act(() => {
      vi.advanceTimersByTime(FX_FADE_MS);
    });
    expect(container.querySelector("[data-amr-fx]")).toBeNull();
  });

  it("sets no air for a scene without weather, or a reaction", () => {
    const { container, images } = mountLoaded();
    act(() => useMascotStore.getState().playNow("scene:sun"));
    act(() => images.find((i) => /amr-sun\./.test(i.src))?.onload?.());
    expect(shotOf(container)).toBe("clip:scene:sun");
    expect(container.querySelector("[data-amr-fx]")).toBeNull();
    act(() => useMascotStore.getState().playNow("poke"));
    expect(container.querySelector("[data-amr-fx]")).toBeNull();
  });

  it("cuts a reaction short for one played now", () => {
    const { container } = mountLoaded();
    act(() => {
      useMascotStore.getState().queueReaction("wave");
      useMascotStore.getState().queueReaction("nod");
    });
    expect(shotOf(container)).toMatch(/^waving/);
    act(() => useMascotStore.getState().playNow("poke"));
    expect(shotOf(container)).toBe("clip:poke");
    expect(useMascotStore.getState().reactionQueue).toEqual([]);
  });

  it("stands in a live-sheet pose for a clip whose pack isn't in yet, and fetches it", () => {
    const { container, images } = mountLoaded();
    const before = images.length;
    act(() => useMascotStore.getState().queueReaction("highFive"));
    expect(shotOf(container)).toMatch(/^waving/);
    expect(images.slice(before).map((image) => image.src)).toEqual([
      expect.stringMatching(/amr-v004\./),
      expect.stringMatching(/amr-a090\./), // the drawn one: his palm meets yours
    ]);
  });

  it("finishes a poke before using the new artwork and keeps both in rotation", () => {
    const { container, images } = mountLoaded();
    const poke = () => act(() => useMascotStore.getState().playNow("poke"));
    poke();
    expect(shotOf(container)).toBe("clip:poke");
    const pack = images.find((image) => /amr-v010\./.test(image.src))!;
    act(() => pack.onload?.());
    expect(shotOf(container)).toBe("clip:poke");
    act(() => vi.advanceTimersByTime(1200));
    expect(shotOf(container)).toMatch(/^idle/);
    poke();
    expect(shotOf(container)).toBe("clip:scene:v010");
    expect(clipLayer(container).style.backgroundImage).toMatch(/amr-v010\./);
    expect(useMascotStore.getState().acting).toBe("poke");
    act(() => vi.advanceTimersByTime(reactionSeconds("scene:v010") * 1000 + 1));
    expect(shotOf(container)).toMatch(/^idle/);
    poke();
    expect(shotOf(container)).toBe("clip:poke");
    expect(images.filter((image) => image.src === pack.src)).toHaveLength(1);
  });

  it("dangles while carried", () => {
    const { container } = mountLoaded();
    act(() => useMascotStore.getState().setDrag(0));
    expect(shotOf(container)).toBe("clip:lifted");
    expect(clipLayer(container).style.backgroundImage).toMatch(/amr-lifted\./);
  });

  it("plays a scene whose pack came in late all the way through, not what's left of its time", () => {
    const { container, images } = mountLoaded();
    act(() => useMascotStore.getState().playNow("scene:rabbit"));
    expect(shotOf(container)).not.toBe("clip:scene:rabbit"); // its pack is still coming
    act(() => vi.advanceTimersByTime(2000)); // of a 3.1 s story
    act(() => images.find((i) => /amr-rabbit\./.test(i.src))?.onload?.());
    expect(shotOf(container)).toBe("clip:scene:rabbit");
    act(() => vi.advanceTimersByTime(3000));
    expect(shotOf(container)).toBe("clip:scene:rabbit");
    act(() => vi.advanceTimersByTime(200));
    expect(shotOf(container)).toMatch(/^idle/);
  });

  it("holds a decision for as long as it lasts, a reaction over it not replaying its way in", () => {
    const { container, images } = mountLoaded();
    act(() => useMascotStore.getState().setHold("scene:decide", true));
    act(() => images.find((i) => /amr-decide\./.test(i.src))?.onload?.());
    expect(shotOf(container)).toBe("hold:scene:decide");
    // No timer ends a wait for the visitor, and no default is chosen.
    act(() => vi.advanceTimersByTime(10 * 60_000));
    expect(shotOf(container)).toBe("hold:scene:decide");
    // A tap shows over it; then he's waiting again, not offering the options anew.
    act(() => useMascotStore.getState().playNow("poke"));
    expect(shotOf(container)).toBe("clip:poke");
    act(() => vi.advanceTimersByTime(1200));
    expect(shotOf(container)).toBe("hold:scene:decide");
    const cell = Math.round(
      (-parseFloat(clipLayer(container).style.backgroundPosition) /
        parseFloat(clipLayer(container).style.backgroundSize)) *
        8
    );
    expect([5, 6]).toContain(cell); // decide.wait-a or decide.wait-b, not decide.present
    act(() => useMascotStore.getState().setHold("scene:decide", false));
    expect(shotOf(container)).toMatch(/^idle/);
  });

  it("plays a held scene asked for as a story from its start, not from the hold's clock", () => {
    const { container, images } = mountLoaded();
    act(() => useMascotStore.getState().setHold("scene:quiet", true));
    act(() => images.find((i) => /amr-quiet\./.test(i.src))?.onload?.());
    act(() => vi.advanceTimersByTime(20_000)); // long settled
    expect(shotOf(container)).toBe("hold:scene:quiet");
    act(() => useMascotStore.getState().playNow("scene:quiet")); // /play bell
    expect(shotOf(container)).toBe("clip:scene:quiet");
    const cell = Math.round(
      (-parseFloat(clipLayer(container).style.backgroundPosition) /
        parseFloat(clipLayer(container).style.backgroundSize)) *
        8
    );
    expect(Math.abs(cell)).toBe(0); // quiet.bell, the story's first frame
  });

  it("lets a held pose go and shows the Zzz while he dozes", () => {
    const { container, images } = mountLoaded();
    act(() => useMascotStore.getState().setHold("dozing", true));
    act(() => images.filter((i) => /amr-a1(17|18|22)\./.test(i.src)).forEach((i) => i.onload?.()));
    expect(shotOf(container)).toBe("clip:drawn:hold.dozing");
    expect(container.textContent).toContain("Z");
    act(() => useMascotStore.getState().setHold("dozing", false));
    expect(shotOf(container)).toMatch(/^idle/);
    expect(container.textContent).not.toContain("Z");
  });
});
