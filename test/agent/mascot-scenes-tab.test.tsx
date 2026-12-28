/**
 * Amr's scenes (src/components/agent/mascot/scenes-tab.tsx): the gallery of every
 * story he can act out on request, and the header button that opens it.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import companion from "../../docs/mascot/companion-scenes.json";

const h = vi.hoisted(() => ({
  auth: null as { status: string; user: { id: string } | null } | null,
  /** Scenes the test pretends have no pack yet. */
  unshipped: new Set<string>(),
  /** His sheet fails to load once his figure mounts. */
  figureFails: false,
}));

vi.mock("@/components/agent/mascot/engine/sprite-poses", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/components/agent/mascot/engine/sprite-poses")>();
  return {
    ...real,
    shippedScene: (name: string) => (h.unshipped.has(name) ? undefined : real.shippedScene(name)),
  };
});
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => h.auth }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/agent/mascot/mascot-sprite", async () => {
  const { useEffect } = await import("react");
  return {
    default: function Sprite({ onLoadError }: { onLoadError?: () => void }) {
      useEffect(() => {
        if (h.figureFails) onLoadError?.();
      }, [onLoadError]);
      return <div data-testid="mascot-sprite" />;
    },
  };
});

import ScenesTab, {
  COMPANION_TITLES,
  NEEDS_FLOOR,
  NEEDS_WALL,
  NO_FLOOR,
  SCENES_ANNOUNCE_MS,
} from "@/components/agent/mascot/scenes-tab";
import { SEARCH_ANNOUNCE_MS } from "@/components/agent/mascot/visitor-guide";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { MascotAssistant } from "@/components/agent/mascot/mascot-assistant";
import { PANEL_SUBTITLE } from "@/components/agent/mascot/panel-chrome";
import { EXPANSION_SHEETS } from "@/components/agent/mascot/engine/expansion-table";
import { EXPANSION_TITLES } from "@/components/agent/mascot/engine/expansion-titles";
import { ALBUM_THUMB_INDEX, ALBUM_TITLES } from "@/components/agent/mascot/engine/album-thumbs";
import {
  __resetCompanyForTests,
  mountCompany,
} from "@/components/agent/mascot/engine/company/gate";
import { friendOf } from "@/components/agent/mascot/engine/company/scripts";
import { APP_RAIL_VAR } from "@/lib/layout/amr-sheet";
import { SCENE_THUMBS, THUMB_INDEX } from "@/components/agent/mascot/engine/scene-thumbs";
import { PAGE_LIST } from "@/components/agent/mascot/engine/outing/thumbs";
import { COMPANION_SCENES, SCENES, galleryScene } from "@/components/agent/mascot/engine/scenes";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { useAgentStore } from "@/lib/agent/store";

const FAMILY_HEADINGS: Array<[string, string]> = [
  ["reading", "Reading"],
  ["tools", "Tool lab"],
  ["team", "Team and decisions"],
  ["cast", "Cast encounters"],
  ["guides", "Guides"],
  ["play", "Play"],
];

/** What the album brought, and what they do on the page's own parts: scenes with friends, games, his new moves. */
const ALBUM_HEADINGS = [
  "Friends who drop in",
  "Two friends and Amr watching",
  "Everybody together",
  "Amr out on the page",
  "Amr and friends on the page",
  "His friends on the page",
  "Play with Amr",
  "Amr by himself",
];
const ALBUM_SCENE_COUNT = Object.keys(ALBUM_THUMB_INDEX).length + PAGE_LIST.length;

/** The scene buttons in one family's list, by their labels. */
const labelsIn = (list: HTMLElement) =>
  within(list)
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label"));

const play = (title: string) => screen.getByRole("button", { name: `Play: ${title}` });

/** The count under the filter, by its words (it is not a live region). */
const countLine = (text: string) => screen.getByText(text, { selector: "p" });

beforeEach(() => {
  h.unshipped = new Set();
  h.figureFails = false;
  useMascotStore.getState().reset();
});

/** The build's GALLERY_HOLDS (scripts/build-mascot-expansion.py): {pack: the beat its thumbnail shows}. */
function galleryHolds(): Record<string, number> {
  const src = readFileSync(
    path.join(process.cwd(), "scripts", "build-mascot-expansion.py"),
    "utf8"
  );
  const table = src.match(/^GALLERY_HOLDS: dict\[str, int\] = \{([^}]*)\}/m);
  expect(table, "GALLERY_HOLDS in the build").not.toBeNull();
  return Object.fromEntries(
    Array.from(table![1].matchAll(/"(\w+)":\s*(\d+)/g)).map((m) => [m[1], Number(m[2])])
  );
}

describe("the companion stories' titles", () => {
  it("are the ones docs/mascot/companion-scenes.json gives the stories /play takes", () => {
    const titles = Object.fromEntries(companion.sheets.map((s) => [s.pack, s.title]));
    expect(COMPANION_TITLES).toEqual(
      Object.fromEntries(COMPANION_SCENES.play.map((name) => [name, titles[name]]))
    );
  });
});

describe("the Scenes tab", () => {
  it("lists what the album brought, the companion stories, then each expansion family", () => {
    render(<ScenesTab onPlay={() => {}} />);
    expect(screen.getAllByRole("heading").map((el) => el.textContent)).toEqual([
      ...ALBUM_HEADINGS,
      "Companion stories",
      ...FAMILY_HEADINGS.map(([, title]) => title),
    ]);
    expect(labelsIn(screen.getByRole("list", { name: "Companion stories" }))).toEqual(
      COMPANION_SCENES.play.map((name) => `Play: ${COMPANION_TITLES[name]}`)
    );
    for (const [family, title] of FAMILY_HEADINGS) {
      expect(labelsIn(screen.getByRole("list", { name: title })), family).toEqual(
        EXPANSION_SHEETS.filter((s) => s.family === family).map(
          (s) => `Play: ${EXPANSION_TITLES[s.pack]}`
        )
      );
    }
    expect(
      countLine(
        `${ALBUM_SCENE_COUNT + COMPANION_SCENES.play.length + EXPANSION_SHEETS.length} scenes. Tap one and Amr acts it out, just for fun.`
      )
    ).toBeInTheDocument();
  });

  it("heads each family in sentence case, under the name plate, on the strip's paper", () => {
    render(<ScenesTab onPlay={() => {}} />);
    const root = screen.getByTestId("mascot-scenes");
    for (const heading of screen.getAllByRole("heading")) {
      // The plate is the panel's h2.
      expect(heading.tagName, heading.textContent ?? "").toBe("H3");
      expect(heading).toHaveClass("sticky", "bg-bg", "text-xs", "font-semibold", "text-sub");
      expect(heading).not.toHaveClass("bg-surface-deep");
    }
    // No capitals for show anywhere in the tab (the panel's comic rule).
    expect(root.querySelectorAll(".uppercase")).toHaveLength(0);
    expect(root.innerHTML).not.toMatch(/uppercase/);
  });

  it("leaves out a scene whose pack doesn't ship, and a family with none", () => {
    h.unshipped = new Set([
      "x002",
      "rabbit",
      ...EXPANSION_SHEETS.filter((s) => s.family === "guides").map((s) => galleryScene(s.pack)),
    ]);
    render(<ScenesTab onPlay={() => {}} />);
    expect(screen.queryByRole("button", { name: `Play: ${EXPANSION_TITLES.x002}` })).toBeNull();
    expect(screen.queryByRole("button", { name: "Play: Deadline Rabbit Rush" })).toBeNull();
    expect(play(EXPANSION_TITLES.x001)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Guides" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Guides" })).toBeNull();
  });

  it("asks X112's pack for the filter variant it plays", () => {
    h.unshipped = new Set(["x112.filter"]);
    render(<ScenesTab onPlay={() => {}} />);
    expect(screen.queryByRole("button", { name: `Play: ${EXPANSION_TITLES.x112}` })).toBeNull();
  });

  it("narrows to the titles that match, and says how many", () => {
    render(<ScenesTab onPlay={() => {}} />);
    const filter = screen.getByLabelText("Find a scene");

    fireEvent.change(filter, { target: { value: "KEYSTONE" } });
    expect(screen.getAllByRole("button", { name: /^Play: / })).toHaveLength(1);
    expect(play(EXPANSION_TITLES.x120)).toBeInTheDocument();
    expect(screen.getAllByRole("heading").map((el) => el.textContent)).toEqual(["Play"]);
    expect(countLine("1 scene matches “KEYSTONE”.")).toBeInTheDocument();

    // A straight apostrophe finds a curly one.
    fireEvent.change(filter, { target: { value: "model's limits" } });
    expect(play(EXPANSION_TITLES.x053)).toBeInTheDocument();

    fireEvent.change(filter, { target: { value: "story" } });
    const matching = [
      ...COMPANION_SCENES.play.map((n) => COMPANION_TITLES[n]),
      ...Object.values(EXPANSION_TITLES),
    ].filter((t) => t.toLowerCase().includes("story"));
    expect(matching.length).toBeGreaterThan(1);
    expect(screen.getAllByRole("button", { name: /^Play: / })).toHaveLength(matching.length);
    expect(countLine(`${matching.length} scenes match “story”.`)).toBeInTheDocument();

    fireEvent.change(filter, { target: { value: "zzqx" } });
    expect(screen.queryAllByRole("button", { name: /^Play: / })).toEqual([]);
    expect(screen.queryAllByRole("list")).toEqual([]);
    expect(countLine("No scenes match “zzqx”.")).toBeInTheDocument();
  });

  it("reads the count out once typing has stopped, through the app's one announcer", () => {
    expect(SCENES_ANNOUNCE_MS).toBe(SEARCH_ANNOUNCE_MS);
    vi.useFakeTimers();
    try {
      render(
        <LiveAnnouncerProvider>
          <ScenesTab onPlay={() => {}} />
        </LiveAnnouncerProvider>
      );
      const root = screen.getByTestId("mascot-scenes");
      const live = '[role="status"], [role="alert"], [role="log"], [aria-live]';
      expect(root.querySelectorAll(live)).toHaveLength(0);
      const said = screen.getByTestId("live-polite");
      // The list as it opens is not read out.
      act(() => vi.advanceTimersByTime(SCENES_ANNOUNCE_MS + 50));
      expect(said).toHaveTextContent("");

      const filter = screen.getByLabelText("Find a scene");
      fireEvent.change(filter, { target: { value: "stor" } });
      act(() => vi.advanceTimersByTime(SCENES_ANNOUNCE_MS - 100));
      // Still typing: the wait starts again.
      fireEvent.change(filter, { target: { value: "zzqx" } });
      act(() => vi.advanceTimersByTime(SCENES_ANNOUNCE_MS - 1));
      expect(said).toHaveTextContent("");
      // The announcer's own 50 ms clear-then-say comes after the wait.
      act(() => vi.advanceTimersByTime(1 + 50));
      expect(said).toHaveTextContent("No scenes match “zzqx”.");
      expect(root.querySelectorAll(live)).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("plays the scene tapped, then closes the panel so he's in view", () => {
    const onPlay = vi.fn();
    render(<ScenesTab onPlay={onPlay} />);

    fireEvent.click(play(EXPANSION_TITLES.x001));
    expect(useMascotStore.getState().reactionQueue).toEqual(["scene:x001"]);
    expect(onPlay).toHaveBeenCalledTimes(1);

    // X112 plays its explanatory filter moment, not the reset after it.
    fireEvent.click(play(EXPANSION_TITLES.x112));
    expect(useMascotStore.getState().reactionQueue).toEqual(["scene:x112.filter"]);

    fireEvent.click(play("AI Reviewer"));
    expect(useMascotStore.getState().reactionQueue).toEqual(["scene:reviewer"]);
    expect(onPlay).toHaveBeenCalledTimes(3);
  });

  describe("where he has no floor, or no edge", () => {
    const calls: unknown[] = [];
    let unmount = () => {};
    beforeEach(() => {
      calls.length = 0;
      unmount = mountCompany({
        call: (c) => calls.push(c) > 0,
        onStage: () => null,
        ready: () => true,
      });
    });
    afterEach(() => {
      unmount();
      __resetCompanyForTests();
      document.documentElement.style.removeProperty(APP_RAIL_VAR);
    });
    const friend = () =>
      screen.getAllByRole("button", { name: new RegExp(`, with ${friendOf("duck").name}$`) })[0];

    it("sends for a friend from a bottom corner, once the panel has closed", () => {
      const order: string[] = [];
      render(<ScenesTab onPlay={() => order.push("closed")} />);
      fireEvent.click(friend());
      expect(order).toEqual(["closed"]);
      expect(calls).toEqual([{ scene: expect.stringMatching(/^a\d{3}$/), asked: true }]);
    });

    it("says why nobody comes to a top corner, though he's docked below in a phone's sheet", () => {
      const onPlay = vi.fn();
      useMascotStore.getState().setCorner("topRight");
      useMascotStore.getState().setPlacement({ side: "right", edge: "bottom" }, 0);
      render(<ScenesTab onPlay={onPlay} />);
      fireEvent.click(friend());
      expect(countLine(NO_FLOOR)).toBeInTheDocument();
      expect(onPlay).not.toHaveBeenCalled();
      expect(calls).toEqual([]);
      // Looking for something else, the count is what's wanted again.
      fireEvent.change(screen.getByLabelText("Find a scene"), { target: { value: "zzqx" } });
      expect(countLine("No scenes match “zzqx”.")).toBeInTheDocument();
      // And moved to the floor, they come.
      fireEvent.change(screen.getByLabelText("Find a scene"), { target: { value: "" } });
      act(() => useMascotStore.getState().setCorner("bottomRight"));
      fireEvent.click(friend());
      expect(calls).toHaveLength(1);
    });

    it("keeps the moves that need the screen's edge for where he has it", () => {
      const onPlay = vi.fn();
      const popsUp = ALBUM_TITLES.a150;
      const peeks = ALBUM_TITLES.a149;
      useMascotStore.getState().setCorner("topLeft");
      render(<ScenesTab onPlay={onPlay} />);
      fireEvent.click(play(popsUp));
      expect(countLine(NEEDS_FLOOR)).toBeInTheDocument();
      // On the left, from md, the app's rail stands where the edge would be.
      act(() => useMascotStore.getState().setCorner("bottomLeft"));
      document.documentElement.style.setProperty(APP_RAIL_VAR, "64px");
      fireEvent.click(play(peeks));
      expect(countLine(NEEDS_WALL)).toBeInTheDocument();
      expect(useMascotStore.getState().reactionQueue).toEqual([]);
      fireEvent.click(play(popsUp));
      expect(useMascotStore.getState().reactionQueue).toEqual(["scene:a150"]);
      expect(onPlay).toHaveBeenCalledTimes(1);
    });
  });

  it("shows each scene's picture from the one atlas, scaled to fit", () => {
    render(<ScenesTab onPlay={() => {}} />);
    const thumb = (title: string) => play(title).querySelector<HTMLElement>("[data-amr-thumb]")!;
    const x025 = thumb(EXPANSION_TITLES.x025);
    expect(x025).toHaveAttribute("aria-hidden", "true");
    expect(x025.style.backgroundImage).toContain(SCENE_THUMBS.src);
    expect(x025.style.width).toBe("54px");
    expect(x025.style.height).toBe("63px");
    expect(x025.style.backgroundSize).toBe(
      `${SCENE_THUMBS.columns * 54}px ${SCENE_THUMBS.rows * 63}px`
    );
    const cell = THUMB_INDEX.x025;
    const col = cell % SCENE_THUMBS.columns;
    const row = Math.floor(cell / SCENE_THUMBS.columns);
    expect(x025.style.backgroundPosition).toBe(`-${col * 54}px -${row * 63}px`);
    expect(thumb("AI Reviewer").style.backgroundImage).toContain(SCENE_THUMBS.src);
  });

  it("pictures each expansion scene by the pose a tap leaves him in", () => {
    const holds = galleryHolds();
    // The build draws a variant's held beat for exactly the packs played as a variant…
    expect(Object.keys(holds).sort()).toEqual(
      EXPANSION_SHEETS.filter((s) => galleryScene(s.pack) !== s.pack)
        .map((s) => s.pack)
        .sort()
    );
    // …so every thumbnail is the still of the scene the tab plays (X112: its fifth beat).
    for (const s of EXPANSION_SHEETS) {
      const beat = holds[s.pack] ?? s.last ?? 8;
      expect(`${s.pack}.${beat}`, s.pack).toBe(SCENES[galleryScene(s.pack)].still);
    }
    expect(holds.x112).toBe(5);
  });

  it("empties the filter on Escape before Escape may close the panel", () => {
    const onDocEsc = vi.fn();
    document.addEventListener("keydown", onDocEsc);
    try {
      render(<ScenesTab onPlay={() => {}} />);
      const filter = screen.getByLabelText("Find a scene");
      fireEvent.change(filter, { target: { value: "story" } });

      fireEvent.keyDown(filter, { key: "Escape" });
      expect(filter).toHaveValue("");
      expect(onDocEsc).not.toHaveBeenCalled();

      fireEvent.keyDown(filter, { key: "Escape" });
      expect(onDocEsc).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", onDocEsc);
    }
  });

  it("gives every scene a touch-sized button with a visible focus ring", () => {
    render(<ScenesTab onPlay={() => {}} />);
    for (const button of screen.getAllByRole("button", { name: /^Play: / })) {
      expect(button).toHaveClass("min-touch-coarse", "focus-visible:ring-2");
    }
  });

  it("moves through the list with the arrow keys, from the field and back to it", () => {
    render(<ScenesTab onPlay={() => {}} />);
    const filter = screen.getByLabelText("Find a scene");
    const buttons = screen.getAllByRole("button", { name: /^Play: / });

    filter.focus();
    fireEvent.keyDown(filter, { key: "ArrowDown" });
    expect(buttons[0]).toHaveFocus();
    fireEvent.keyDown(buttons[0], { key: "ArrowDown" });
    expect(buttons[1]).toHaveFocus();
    fireEvent.keyDown(buttons[1], { key: "End" });
    expect(buttons.at(-1)).toHaveFocus();
    fireEvent.keyDown(buttons.at(-1)!, { key: "Home" });
    expect(buttons[0]).toHaveFocus();
    fireEvent.keyDown(buttons[0], { key: "ArrowUp" });
    expect(filter).toHaveFocus();
  });
});

function stubDesktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

describe("the Scenes button in Amr's panel", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    stubDesktop();
    h.auth = { status: "anonymous", user: null };
    useAgentStore.setState({ open: true });
  });

  afterEach(() => {
    useAgentStore.setState({ open: false });
    vi.unstubAllGlobals();
  });

  const scenesButton = () => screen.getByRole("button", { name: "Amr's scenes" });
  const header = () => document.querySelector<HTMLElement>("[data-panel-header]")!;

  it("isn't offered once his figure fails to load: no one could act a scene out", async () => {
    h.figureFails = true;
    render(<MascotAssistant />);
    fireEvent.click(scenesButton());
    await screen.findByTestId("mascot-scenes");

    // A first key press starts loading his figure, which fails.
    fireEvent.keyDown(window, { key: "Shift" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Amr's scenes" })).toBeNull());
    expect(screen.queryByTestId("mascot-scenes")).toBeNull();
    // The guide loads lazily, so on a slow runner it can arrive a moment later.
    expect(await screen.findByTestId("mascot-visitor-guide")).toBeVisible();
  });

  // Its own limit: the figure's first try of its own waits the real 2 s
  // (FIGURE_RETRY_MS[0]), and the wait for it allows 4 s, more than the
  // default 5 s leaves on a loaded runner once the panel has loaded.
  it("stays away while his failed figure is tried again, and comes back once he is drawn", async () => {
    h.figureFails = true;
    render(<MascotAssistant />);
    await screen.findByTestId("mascot-visitor-guide");
    fireEvent.keyDown(window, { key: "Shift" });
    // It failed: the plate stands in, and a try of its own is to come.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Amr's scenes" })).toBeNull());
    await waitFor(() => expect(screen.queryByTestId("mascot-sprite")).toBeNull());

    // The try mounts his figure again; until it is drawn the button stays away.
    h.figureFails = false;
    await waitFor(() => expect(screen.getByTestId("mascot-sprite")).toBeInTheDocument(), {
      timeout: 4000,
    });
    expect(screen.queryByRole("button", { name: "Amr's scenes" })).toBeNull();

    act(() => useMascotStore.setState({ ready: true }));
    expect(scenesButton()).toBeEnabled();
  }, 15_000);

  it("keeps the header to one line on a narrow phone", async () => {
    render(<MascotAssistant />);
    await screen.findByTestId("mascot-visitor-guide");
    // What the panel shows fills the header's one subtitle line, which truncates
    // and adds nothing to the header's width (w-0 min-w-full); the plate's
    // column shrinks down to the plate and no further, so the plate never lies
    // over an icon.
    const subtitle = screen.getByText(PANEL_SUBTITLE.guide).closest("p");
    expect(subtitle).toHaveClass("truncate", "w-0", "min-w-full");
    expect(subtitle!.parentElement).toHaveClass("min-w-min", "flex-1");
    expect(scenesButton().parentElement).toHaveClass("shrink-0");
  });

  it.each([
    ["the owner", { status: "authenticated", user: { id: "u1" } }],
    ["a visitor", { status: "anonymous", user: null }],
  ])(
    "opens them for %s in place of the tool finder, and toggles back to it",
    async (_who, auth) => {
      h.auth = auth;
      render(<MascotAssistant />);
      const guide = await screen.findByTestId("mascot-visitor-guide");
      expect(scenesButton()).toHaveAttribute("title", "Scenes");
      expect(scenesButton()).toHaveAttribute("aria-pressed", "false");
      // A header icon: 44 px on a touch screen, in px so 200% text grows only the words.
      expect(scenesButton()).toHaveClass(
        "pointer-coarse:min-h-[44px]",
        "pointer-coarse:min-w-[44px]"
      );
      // A search half typed is still there afterwards.
      const search = screen.getByLabelText("What do you need to do?");
      fireEvent.change(search, { target: { value: "retro" } });

      fireEvent.click(scenesButton());
      expect(await screen.findByTestId("mascot-scenes")).toBeInTheDocument();
      expect(scenesButton()).toHaveAttribute("aria-pressed", "true");
      // The tool finder stays mounted underneath, hidden.
      expect(guide).not.toBeVisible();
      // The header names the scenes, not the tool finder under them.
      expect(within(header()).getByText(PANEL_SUBTITLE.scenes)).toBeInTheDocument();
      expect(within(header()).queryByText(PANEL_SUBTITLE.guide)).toBeNull();

      fireEvent.click(scenesButton());
      expect(screen.queryByTestId("mascot-scenes")).toBeNull();
      expect(scenesButton()).toHaveAttribute("aria-pressed", "false");
      expect(guide).toBeVisible();
      expect(search).toHaveValue("retro");
      expect(within(header()).getByText(PANEL_SUBTITLE.guide)).toBeInTheDocument();
    }
  );

  it("plays the scene tapped and closes the panel, which opens on the tool finder again", async () => {
    const { rerender } = render(<MascotAssistant />);
    fireEvent.click(scenesButton());
    await screen.findByTestId("mascot-scenes");
    fireEvent.click(play(EXPANSION_TITLES.x112));
    expect(useMascotStore.getState().reactionQueue).toEqual(["scene:x112.filter"]);
    expect(useAgentStore.getState().open).toBe(false);

    // Opened again, the panel starts on the tool finder, not on the scenes.
    act(() => useAgentStore.setState({ open: true }));
    rerender(<MascotAssistant />);
    expect(screen.getByTestId("mascot-visitor-guide")).toBeVisible();
    expect(screen.queryByTestId("mascot-scenes")).toBeNull();
    expect(scenesButton()).toHaveAttribute("aria-pressed", "false");
  });

  it("closes the panel its one way for a scene tapped, so focus comes back to Amr", async () => {
    render(<MascotAssistant />);
    fireEvent.click(scenesButton());
    await screen.findByTestId("mascot-scenes");
    const scene = play(EXPANSION_TITLES.x112);
    scene.focus();
    fireEvent.click(scene);
    expect(useAgentStore.getState().open).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    // No opener held focus when the panel opened: his own button takes it.
    expect(document.querySelector("[data-amr-button]")).toHaveFocus();
  });
});
