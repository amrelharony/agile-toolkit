/**
 * Who comes to see Amr now, and for what. The one whose scene belongs on this page comes
 * first, then the ones the visitor hasn't met; two friends together, and a crowd, only
 * once the visitor knows them. Never a scene that has just been on, nor one the screen
 * has no room for.
 *
 * Pure: the page, the hour, the dice and what he remembers are passed in.
 */

import { CROWDS, DUOS, FRIEND_IDS, PAIRS, type Act, type FriendId } from "./scripts";
import { placeAct, standsOf, type Room } from "./visit";

export interface Now {
  path: string;
  /** After dark, where the visitor is. */
  evening: boolean;
  /** The friends who have come by before. */
  met: readonly string[];
  /** The last things he did, scenes with friends among them (visitKey). */
  recent: readonly string[];
  /** Friends who are on the page already, on home's stage (lib/agent/mascot/on-stage.ts). */
  here?: readonly string[];
  room: Room;
  side: "left" | "right";
}

/** How a visit is remembered among the last things he did. */
export const visitKey = (act: { code: string }): string => `company:${act.code}`;

/** Whether everyone in an act has been before. */
export function acquaintances(act: Act, met: readonly string[]): boolean {
  return standsOf(act).cast.every(([id]) => met.includes(id));
}

/** On its own page a scene is this much likelier; a new face, that much. */
const WEIGHT = { page: 30, stranger: 4, usual: 1, pair: 2, crowd: 3 } as const;
/** The two crowds that pass the time. The others have moments of their own. */
const PASTIMES: readonly Act[] = [CROWDS.pull, CROWDS.reach];

/** What may come, and how likely each is. */
export function candidates(now: Now): Array<{ act: Act; weight: number }> {
  const fits = (act: Act) =>
    !now.recent.includes(visitKey(act)) &&
    !standsOf(act).cast.some(([id]) => now.here?.includes(id)) &&
    (!act.evening || now.evening) &&
    placeAct(act, now.room, now.side) !== null;
  const duos = FRIEND_IDS.flatMap((id: FriendId) => {
    const known = now.met.includes(id);
    return DUOS[id].map((act, i) => {
      const here = act.pages?.test(now.path) === true;
      // A stranger introduces itself with its own first scene, or on its own page.
      const weight = here ? WEIGHT.page : known ? WEIGHT.usual : i === 0 ? WEIGHT.stranger : 0;
      return { act, weight };
    });
  });
  const known = (weight: number) => (act: Act) => ({
    act,
    weight: acquaintances(act, now.met) ? weight : 0,
  });
  return [...duos, ...PAIRS.map(known(WEIGHT.pair)), ...PASTIMES.map(known(WEIGHT.crowd))].filter(
    ({ act, weight }) => weight > 0 && fits(act)
  );
}

/** Somebody's scene for now, or null when nobody can come. */
export function chooseAct(now: Now, random: () => number = Math.random): Act | null {
  const list = candidates(now);
  let at = random() * list.reduce((sum, c) => sum + c.weight, 0);
  for (const { act, weight } of list) {
    at -= weight;
    if (at < 0) return act;
  }
  return list[list.length - 1]?.act ?? null;
}
