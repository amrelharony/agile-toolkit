/**
 * What an opening plays, whichever kind it is: a scene of the book (an act of the company's,
 * mascot/engine/company/scripts.ts, on a sheet of its own) or one of the films drawn for this
 * panel (films.ts). play.ts stages either from this alone: who is in it, where on the stage
 * they stand, and which picture shows when.
 *
 * Places are units from the stage's left edge (he stands 177).
 */

import type { Beat } from "@/components/agent/mascot/engine/album-script";
import { timing } from "@/components/agent/mascot/engine/company/actor";
import {
  ACTS,
  type Act,
  type FriendId,
  type Stand,
} from "@/components/agent/mascot/engine/company/scripts";
import { STAGE_SHEETS, type StageId } from "@/components/agent/mascot/engine/company/stage-sheets";
import { standsOf, stillSlot, widthOf } from "@/components/agent/mascot/engine/company/visit";
import { FILM_SHEETS, type FilmId } from "./film-sheets";
import { filmOf, type Film } from "./films";

/** The stage: the drawings' 480 x 328 frame (home-hero.ts), and its floor. */
export const STAGE = { w: 420, h: 287, floor: 262.5 } as const;

/** A sheet the stage is drawn from: the company's, or a film. */
export type SheetId = StageId | FilmId;

export interface Scene {
  code: SheetId;
  title: string;
  /** Every picture in turn, and how long it shows. */
  beats: readonly Beat[];
  /** The one picture that says it. */
  still: number;
  /** The sheet's own left edge on the stage, and its floor, down from its top. */
  left: number;
  floor: number;
  /** Where Amr stands as it begins and as it ends; null when he only watches. */
  amr: Stand | null;
  cast: ReadonlyArray<readonly [FriendId, Stand]>;
  /** For the hours after dark. */
  evening: boolean;
  /** They were at it before anybody came: nobody walks in to it. */
  going: boolean;
  /** How he is as it ends, when he isn't standing. */
  up?: "floor" | "knee" | "bent";
  film?: Film;
}

/** Between a scene of theirs and Amr, who watches it. */
export const WATCHING_GAP = 46;
/** From his feet to the edge of the picture he's in, on either side of the stage. */
export const WING = 62;
/** Beside his button a quiet moment may last; here the next thing comes sooner. */
const LONGEST_HOLD_MS = 1600;

function fromAct(act: Act): Scene {
  const { amr, cast } = standsOf(act);
  const w = widthOf(act.code);
  // In the middle of the stage; one he only watches, a little aside for him.
  const left = Math.round((STAGE.w - (amr ? w : w + WATCHING_GAP + WING)) / 2);
  const at = ([x0, x1, size]: Stand): Stand => [x0 === null ? null : left + x0, left + x1, size];
  // One that goes on for ever is watched for two rounds of it.
  const beats = [act.line, ...(act.loop ? [act.loop, act.loop] : [])]
    .flatMap(timing)
    .map(([slot, ms]) => [slot, Math.min(ms, LONGEST_HOLD_MS)] as const);
  return {
    code: act.code,
    title: act.title,
    beats,
    still: stillSlot(act),
    left,
    floor: STAGE_SHEETS[act.code].floor,
    amr: amr && at([amr[0] ?? w / 2, amr[1]]),
    cast: cast.map(([id, stand]) => [id, at(stand)] as const),
    evening: !!act.evening,
    // "Quick, look busy!" and the nap.
    going: !!act.loop || act.code === "a246",
    up: act.up,
  };
}

function fromFilm(film: Film): Scene {
  const { left, floor } = FILM_SHEETS[film.code];
  return {
    code: film.code,
    title: film.title,
    beats: timing(film.line),
    still: film.still,
    left,
    floor,
    amr: film.amr,
    cast: Object.entries(film.cast) as Array<[FriendId, Stand]>,
    evening: false,
    going: film.way === "here",
    up: film.up,
    film,
  };
}

const scenes = new Map<SheetId, Scene>();

export function sceneOf({ code }: { code: SheetId }): Scene {
  let scene = scenes.get(code);
  if (!scene) {
    const film = filmOf(code);
    scenes.set(code, (scene = film ? fromFilm(film) : fromAct(ACTS.get(code as StageId) as Act)));
  }
  return scene;
}

/** Who's on besides him. */
export const castOf = (scene: Scene): FriendId[] => scene.cast.map(([id]) => id);
