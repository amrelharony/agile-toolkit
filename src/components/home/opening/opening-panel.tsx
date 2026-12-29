"use client";

/**
 * The comic panel home opens with (DNA-SPEC §8): the team room beside the title, in the
 * page's HTML and inking itself in from the first paint, and then, once the page is up,
 * Amr and a friend from the book in it, somebody else on every visit
 * (opening-show.tsx, code of its own that loads after the page).
 *
 * What's here is what stands still: the frame, the place it's set in, and what is nearer
 * to us than the figures. The panel has its size from the start, so nothing on the page
 * moves for it, and search and the tools never wait for it.
 */

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import dynamic from "next/dynamic";
import { InkScene } from "@/components/ink/ink-scene";
import { part } from "@/components/shared/page-part";
import type { InkScene as Scene } from "@/lib/ink/types";
import { OPENING_KEY, OPENING_PLACE_ATTR } from "@/lib/theme/opening-boot";
import { playedLately } from "./this-visit";
import styles from "./opening.module.css";

const OpeningShow = dynamic(
  part(() => import("./opening-show").then((m) => m.OpeningShow), { quiet: true }),
  { ssr: false }
);

/** Its code may never come: the team room does for every opening then. */
const GIVE_UP_MS = 6000;

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Where the opening is set that home is about to show, when that isn't the team room and it
 * will be shown at all. The head script says the same of the page the visitor came in by;
 * this is for home reached by a link.
 */
function placeAhead(): string | null {
  try {
    const line = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (line?.saveData || (line?.effectiveType && line.effectiveType !== "4g")) return null;
    const { place } =
      playedLately() ??
      (JSON.parse(localStorage.getItem(OPENING_KEY) ?? "{}") as { place?: unknown });
    return typeof place === "string" && place !== "room" ? place : null;
  } catch {
    return null;
  }
}

/** The layers behind the figures, and the ones nearer than they are. */
const split = (scene: Scene): [Scene, Scene] => [
  { ...scene, name: scene.name, layers: scene.layers.filter((l) => l.depth < 1) },
  { ...scene, name: `${scene.name}-near`, layers: scene.layers.filter((l) => l.depth >= 1) },
];

export function OpeningPanel({ room }: { room: Scene }) {
  const [set, setSet] = useState({ scene: room, take: 0 });
  const [back, near] = split(set.scene);

  const setPlace = useCallback((scene: Scene) => {
    document.documentElement.removeAttribute(OPENING_PLACE_ATTR);
    setSet((was) => (was.scene === scene ? was : { scene, take: was.take + 1 }));
  }, []);

  useIsomorphicLayoutEffect(() => {
    const place = placeAhead();
    if (place) document.documentElement.setAttribute(OPENING_PLACE_ATTR, place);
  }, []);
  useEffect(() => {
    const late = setTimeout(
      () => document.documentElement.removeAttribute(OPENING_PLACE_ATTR),
      GIVE_UP_MS
    );
    return () => clearTimeout(late);
  }, []);

  return (
    <div className={`panel ${styles.panel}`} data-opening={set.scene.name}>
      <div className={styles.set} data-opening-set={set.take ? "changed" : "room"}>
        <InkScene key={`back-${set.take}`} scene={back} className={styles.scene} still />
      </div>
      <OpeningShow room={room} setPlace={setPlace} />
      <div className={styles.near} data-opening-set={set.take ? "changed" : "room"}>
        <InkScene key={`near-${set.take}`} scene={near} className={styles.scene} still />
      </div>
    </div>
  );
}
