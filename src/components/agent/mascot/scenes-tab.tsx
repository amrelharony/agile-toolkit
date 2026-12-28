"use client";

/**
 * Amr's scenes: every story he can act out, to play one on purpose.
 *
 * The companion stories the visitor may ask for (COMPANION_SCENES.play), then
 * his friends' visits (engine/company), what they all do on the page's own buttons
 * and cards (engine/outing) and what the album taught him, then
 * the expansion scenes X001–X124 by family, each with a small picture of the
 * pose a tap leaves him in (three atlases for them all: engine/scene-thumbs.ts,
 * engine/album-thumbs.ts, engine/outing/thumbs.ts) and its title. Only scenes whose packs ship. Tapping one plays it now and closes
 * the panel so he's in view: the visitor asked for it, which is the one way
 * these scenes play outside the real moments their rules name. Reduced motion
 * shows the scene's still (the engine's rule), and Quiet silences his speech
 * only.
 *
 * MascotAssistant loads this with next/dynamic when the view first opens, so
 * the titles and the atlas cost nothing until then.
 */

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { Play, Search } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Input } from "@/components/ui/input";
import { HANDS_GAME, playHands } from "@/lib/agent/mascot/games";
import { useMascotStore, type MascotCorner } from "@/lib/agent/mascot/store";
import { ALBUM_THUMBS, ALBUM_THUMB_INDEX, ALBUM_TITLES } from "./engine/album-thumbs";
import { ALBUM_PASTIMES } from "./engine/album-clips";
import { callCompany } from "./engine/company/gate";
import { callOuting } from "./engine/outing/gate";
import { PAGE_LIST, PAGE_THUMBS } from "./engine/outing/thumbs";
import {
  CROWDS,
  DUOS,
  FRIEND_IDS,
  PAIRS,
  friendOf,
  type Act,
  type FriendId,
} from "./engine/company/scripts";
import { EXPANSION_SHEETS, type ExpansionFamily } from "./engine/expansion-table";
import { EXPANSION_TITLES } from "./engine/expansion-titles";
import { SCENE_THUMBS, THUMB_INDEX } from "./engine/scene-thumbs";
import { COMPANION_SCENES, galleryScene, sceneReaction, type SceneName } from "./engine/scenes";
import { shippedScene } from "./engine/sprite-poses";
import { APP_RAIL_VAR } from "@/lib/layout/amr-sheet";
import { DOCK_END } from "./panel-context";

/** The companion stories' titles (docs/mascot/companion-scenes.json; a test keeps them equal). */
export const COMPANION_TITLES: Readonly<Record<string, string>> = {
  reviewer: "AI Reviewer",
  dino: "Dinosaur Priorities",
  rabbit: "Deadline Rabbit Rush",
  octopus: "Octopus Overload",
  ahwa: "Ahwa Debrief",
  escape: "Sticky Escape",
  comic: "Comic to Action",
  retry: "Graceful Retry",
  quiet: "Quiet Companion",
};

/** The expansion families, in the order the tab lists them, with their headings. */
const FAMILIES: ReadonlyArray<[ExpansionFamily, string]> = [
  ["reading", "Reading"],
  ["tools", "Tool lab"],
  ["team", "Team and decisions"],
  ["cast", "Cast encounters"],
  ["guides", "Guides"],
  ["play", "Play"],
];

/**
 * How long typing has to stop before the match count is read out: the tool
 * finder's wait (visitor-guide's SEARCH_ANNOUNCE_MS; a test keeps them
 * equal). Its own number, so this chunk doesn't take the guide's module.
 */
export const SCENES_ANNOUNCE_MS = 450;

/** A thumbnail's size in the list: the atlas cell (72 x 84) at three quarters. */
const THUMB = { w: 54, h: 63 };

interface SceneItem {
  /** The pack (or companion story) it's listed under. */
  key: string;
  /** The scene a tap plays (an expansion pack's gallery variant, where it has one). */
  scene?: SceneName;
  /** Or the visit it asks for: a stage sheet's code (engine/company/gate.ts). */
  visit?: string;
  title: string;
  /** Or the scene on the page's own buttons and cards: a page sheet's code (engine/outing/gate.ts). */
  outing?: string;
  /** Who comes to see him, for a visit, or who's in it. */
  who?: string;
  /** Its cell in the thumbnail atlas, if it has one. */
  thumb: number | undefined;
  atlas?: typeof SCENE_THUMBS | typeof ALBUM_THUMBS | typeof PAGE_THUMBS;
}

interface SceneGroup {
  id: string;
  title: string;
  items: SceneItem[];
}

/** What the album taught him to do alone, in the order the tab lists it. */
const MOVES: ReadonlyArray<[id: string, title: string, scenes: readonly string[]]> = [
  ["games", "Play with Amr", ["a186.wait", "a188", "a189", "a190", "a091", "a087"]],
  [
    "moves",
    "Amr by himself",
    [
      ...["a181", "a182", "a183", "a184", "a185", "a154", "a155", "a055", "a003"],
      ...["a149", "a150", "a156", "a213", "a214", "a215", "a216", "a217", "a218"],
    ],
  ],
];

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** A visit as the tab lists it. */
function visitItem(act: Act, cast: readonly FriendId[]): SceneItem {
  return {
    key: act.code,
    visit: act.code,
    title: act.title,
    who: list.format(cast.map((id) => friendOf(id).name)),
    thumb: ALBUM_THUMB_INDEX[act.code],
    atlas: ALBUM_THUMBS,
  };
}
/** The scenes on the page's own parts, by who's in them. */
const ON_THE_PAGE: ReadonlyArray<
  [id: string, title: string, fits: (who: readonly string[]) => boolean]
> = [
  ["page-amr", "Amr out on the page", (who) => who.length === 1 && who[0] === "amr"],
  ["page-both", "Amr and friends on the page", (who) => who.length > 1 && who.includes("amr")],
  ["page-friends", "His friends on the page", (who) => !who.includes("amr")],
];
const PAGE_ITEMS = PAGE_LIST.map(([code, title, names], cell) => {
  const who = names.split(" ");
  const friends = who.filter((id): id is FriendId => id !== "amr");
  const item: SceneItem = {
    key: code,
    outing: code,
    title,
    ...(friends.length ? { who: list.format(friends.map((id) => friendOf(id).name)) } : {}),
    thumb: cell,
    atlas: PAGE_THUMBS,
  };
  return { who, item };
});

const castOf = (act: Act) => Object.keys(act.cast ?? {}) as FriendId[];

/** Every scene the site can play on request, grouped, leaving out any whose pack doesn't ship. */
function sceneGroups(): SceneGroup[] {
  const groups: SceneGroup[] = [
    {
      id: "friends",
      title: "Friends who drop in",
      items: FRIEND_IDS.flatMap((id) => DUOS[id].map((act) => visitItem(act, [id]))),
    },
    {
      id: "pairs",
      title: "Two friends and Amr watching",
      items: PAIRS.map((act) => visitItem(act, castOf(act))),
    },
    {
      id: "crowds",
      title: "Everybody together",
      items: Object.values(CROWDS).map((act: Act) => visitItem(act, castOf(act))),
    },
    ...ON_THE_PAGE.map(([id, title, fits]) => ({
      id,
      title,
      items: PAGE_ITEMS.filter(({ who }) => fits(who)).map(({ item }) => item),
    })),
    ...MOVES.map(([id, title, scenes]) => ({
      id,
      title,
      items: scenes
        .filter((scene) => shippedScene(scene as SceneName) !== undefined)
        .map((scene) => ({
          key: scene,
          scene: scene as SceneName,
          title: ALBUM_TITLES[scene],
          thumb: ALBUM_THUMB_INDEX[scene],
          atlas: ALBUM_THUMBS,
        })),
    })),
    {
      id: "companion",
      title: "Companion stories",
      items: COMPANION_SCENES.play
        .filter((name) => shippedScene(name) !== undefined)
        .map((name) => ({
          key: name,
          scene: name,
          title: COMPANION_TITLES[name] ?? name,
          thumb: THUMB_INDEX[name],
        })),
    },
    ...FAMILIES.map(([family, title]) => ({
      id: family,
      title,
      items: EXPANSION_SHEETS.filter((s) => s.family === family).flatMap(({ pack }) => {
        const scene = galleryScene(pack);
        if (shippedScene(scene) === undefined) return [];
        return [
          { key: pack, scene, title: EXPANSION_TITLES[pack] ?? pack, thumb: THUMB_INDEX[pack] },
        ];
      }),
    })),
  ];
  return groups.filter((g) => g.items.length > 0);
}

/** For matching: lower case, curly apostrophes made straight. */
const fold = (s: string) => s.toLocaleLowerCase().replace(/[‘’]/g, "'").trim();

/** A thumbnail's piece of its atlas, scaled to THUMB. */
function thumbStyle({ thumb: cell, atlas = SCENE_THUMBS }: SceneItem): CSSProperties {
  const size = { width: THUMB.w, height: THUMB.h };
  if (cell === undefined) return size;
  const col = cell % atlas.columns;
  const row = Math.floor(cell / atlas.columns);
  return {
    ...size,
    backgroundImage: `url(${atlas.src})`,
    backgroundRepeat: "no-repeat",
    backgroundSize: `${atlas.columns * THUMB.w}px ${atlas.rows * THUMB.h}px`,
    backgroundPosition: `-${col * THUMB.w}px -${row * THUMB.h}px`,
  };
}

/** Why nobody comes while he's parked at the top of the screen. */
export const NO_FLOOR =
  "His friends need a floor to walk on. Move Amr to a bottom corner first, then tap again.";

/** Moves that need the screen's bottom edge under him, and those that need its side by him. */
const FLOOR_MOVES: readonly string[] = [...ALBUM_PASTIMES.edge, ...ALBUM_PASTIMES.roam];
const WALL_MOVES: readonly string[] = ["a149", "a156"];
export const NEEDS_FLOOR =
  "He needs the bottom of the screen for that one. Move Amr to a bottom corner first, then tap again.";
export const NEEDS_WALL =
  "He needs the screen's edge beside him for that one. Move Amr to the right first, then tap again.";

/** What a scene is missing in the corner he's in, said to the visitor; null when it can play. */
function missingFor({ scene, visit }: SceneItem, corner: MascotCorner): string | null {
  const upThere = corner.startsWith("top");
  if (visit) return upThere ? NO_FLOOR : null;
  if (!scene || !FLOOR_MOVES.includes(scene)) return null;
  if (upThere) return NEEDS_FLOOR;
  // From md the app's rail stands at the screen's left edge.
  const rail = document.documentElement.style.getPropertyValue(APP_RAIL_VAR).trim();
  return rail && corner.endsWith("Left") && WALL_MOVES.includes(scene) ? NEEDS_WALL : null;
}

const NAV_KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);

export default function ScenesTab({
  onPlay,
}: {
  /** Called once a scene starts: the panel closes so he's in view. */
  onPlay: () => void;
}) {
  const uid = useId();
  const groups = useMemo(sceneGroups, []);
  const total = useMemo(() => groups.reduce((n, g) => n + g.items.length, 0), [groups]);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const wanted = fold(query);
  const shown = useMemo(() => {
    if (!wanted) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => fold(`${it.title} ${it.who ?? ""}`).includes(wanted)),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, wanted]);
  const count = shown.reduce((n, g) => n + g.items.length, 0);
  const typed = query.trim();
  const status = !wanted
    ? `${total} scenes. Tap one and Amr acts it out, just for fun.`
    : count === 0
      ? `No scenes match “${typed}”.`
      : `${count} ${count === 1 ? "scene matches" : "scenes match"} “${typed}”.`;

  // The count, once typing stops: one polite line through the app's
  // announcer, as the tool finder reads its own; each key press starts the
  // wait again. The list as it opens is not read out.
  const announce = useAnnounce();
  useEffect(() => {
    if (!wanted) return;
    const id = setTimeout(() => announce(status), SCENES_ANNOUNCE_MS);
    return () => clearTimeout(id);
  }, [wanted, status, announce]);

  // The corner he goes back to, not where he's docked beside this list on a phone. A note
  // on what a scene is missing there stays up till he's moved or something else is typed.
  const corner = useMascotStore((s) => s.corner);
  const [note, setNote] = useState<{ text: string; corner: MascotCorner } | null>(null);
  const search = (next: string) => {
    setNote(null);
    setQuery(next);
  };

  const play = (item: SceneItem) => {
    const missing = missingFor(item, corner);
    if (missing) {
      setNote({ text: missing, corner });
      announce(missing);
      return;
    }
    const { scene, visit, outing } = item;
    if (outing) {
      onPlay();
      callOuting({ scene: outing, asked: true });
      return;
    }
    if (visit) {
      onPlay();
      callCompany({ scene: visit, asked: true });
      return;
    }
    if (!scene) return;
    // A game is played beside him, not in the panel: it closes first.
    if (scene === HANDS_GAME) {
      onPlay();
      playHands();
      return;
    }
    useMascotStore.getState().playNow(sceneReaction(scene));
    onPlay();
  };

  // Up and down move through the list (and from the field into it), so the
  // keyboard needn't tab past every scene; Home and End jump to its ends.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!NAV_KEYS.has(e.key)) return;
    const filter = filterRef.current;
    const buttons = Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>("[data-amr-scene]") ?? []
    );
    const inFilter = e.currentTarget === filter;
    const i = buttons.indexOf(e.currentTarget as HTMLButtonElement);
    if (!buttons.length || (!inFilter && i < 0)) return;
    // In the field, Home and End move the caret.
    if (inFilter && (e.key === "Home" || e.key === "End")) return;
    let next: HTMLElement | null | undefined;
    if (e.key === "ArrowDown") next = inFilter ? buttons[0] : buttons[i + 1];
    else if (e.key === "ArrowUp") next = inFilter ? undefined : i === 0 ? filter : buttons[i - 1];
    else if (e.key === "Home") next = buttons[0];
    else next = buttons[buttons.length - 1];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  // Escape empties the field first; only an empty one lets it close the panel.
  const onFilterKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      search("");
      return;
    }
    onKeyDown(e);
  };

  return (
    <div ref={rootRef} data-testid="mascot-scenes" className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-1.5 border-b border-border px-4 py-2.5">
        <label htmlFor={`${uid}-filter`} className="sr-only">
          Find a scene
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sub"
            aria-hidden="true"
          />
          <Input
            ref={filterRef}
            id={`${uid}-filter`}
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={onFilterKeyDown}
            placeholder="Find a scene"
            className="pl-9"
            autoComplete="off"
          />
        </div>
        {/* Not a live region: the announcer reads the count once typing
            stops, so it is never said on every key. */}
        <p className="text-xs text-sub">{note?.corner === corner ? note.text : status}</p>
      </div>
      {/* In the phone's sheet it pans (data-amr-scroll) and ends above Amr
          docked there, so no scene scrolls under him. */}
      <div
        data-amr-scroll=""
        className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3 ${DOCK_END}`}
      >
        {shown.map((group) => (
          <div key={group.id} className="pt-2">
            {/* Under the name plate's h2; sentence case, on the panel's own
                paper so no band shows over it. */}
            <Eyebrow
              as="h3"
              id={`${uid}-${group.id}`}
              className="sticky top-0 z-10 bg-bg px-2 py-1"
            >
              {group.title}
            </Eyebrow>
            <ul aria-labelledby={`${uid}-${group.id}`} className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    data-amr-scene
                    aria-label={`Play: ${item.title}${item.who ? `, with ${item.who}` : ""}`}
                    onClick={() => play(item)}
                    onKeyDown={onKeyDown}
                    className="min-touch-coarse group flex w-full scroll-mt-8 items-center gap-3 rounded-md px-2 py-1 text-left transition-colors hover:bg-accent/10 focus-visible:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span
                      aria-hidden="true"
                      data-amr-thumb
                      className="block shrink-0 rounded-md bg-card"
                      style={thumbStyle(item)}
                    />
                    <span className="min-w-0 flex-1 text-sm font-medium text-text group-hover:text-accent">
                      {item.title}
                      {item.who && (
                        <span className="block text-xs font-normal text-sub">{item.who}</span>
                      )}
                    </span>
                    <Play
                      className="h-4 w-4 shrink-0 text-sub group-hover:text-accent"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
