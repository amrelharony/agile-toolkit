/**
 * Where Amr is when he isn't in his corner: on the stage at the top of home
 * (components/home/opening), with a friend from the book. There is one of him, so while
 * the stage has him his corner shows his name plate, and he comes back to it himself:
 * the stage says where he stands, his button (mascot-assistant.tsx) picks him up from
 * exactly there and brings him down under his umbrella. Asked for another scene he goes
 * up again the same way.
 *
 * Only the string between the two, with nothing in it but plain values: neither may pull
 * the other's code in.
 */

/** Where he stands, in viewport px: the middle of his feet, and how big he is drawn. */
export interface StageSpot {
  x: number;
  y: number;
  /** Px to a unit (he is 177 units tall). */
  unit: number;
}

/** On his way off the stage: where from, and what to call once his button has him. */
export interface StageExit {
  /** Null when he can't be seen there any more. */
  spot: () => StageSpot | null;
  gone: () => void;
}

/** On his way up to the stage. */
export interface StageFlight {
  /** Not wanted up there any more: he turns round in the air. */
  back(): void;
  /** Off his way at once: he's in his corner. */
  stop(): void;
}

/** His corner, while his figure stands in it. */
export interface CornerHost {
  /**
   * Go up to that place, and say how it went: true there, false when something took him
   * off his way. Null when he can't be shown doing it.
   */
  flyTo(spot: StageSpot, done: (there: boolean) => void): StageFlight | null;
}

let on = false;
let been = false;
let friends: readonly string[] = [];
let exit: StageExit | null = null;
let corner: CornerHost | null = null;
const listeners = new Set<() => void>();
const emit = () => Array.from(listeners).forEach((fn) => fn());

/** The stage has him: his corner shows his plate. For useSyncExternalStore. */
export const amrOnStage = (): boolean => on;
export function onAmrStage(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** He has been on the stage since the page loaded, so the visitor has seen him move. */
export const amrWasOnStage = (): boolean => been;

/** Which of his friends are on the stage, long after he's left it: nobody is on a page twice. */
export const friendsOnStage = (): readonly string[] => friends;
export function noteFriendsOnStage(ids: readonly string[]): void {
  friends = ids;
}

/** The stage takes him. */
export function takeAmr(): void {
  exit = null;
  been = true;
  if (on) return;
  on = true;
  emit();
}

/** The stage lets him go: with an `exit` he is seen leaving, without one he's simply back. */
export function letAmrGo(next: StageExit | null = null): void {
  exit = next;
  if (!on) return;
  on = false;
  emit();
}

/** His button, as his figure shows again: how he left the stage, once. */
export function takeExit(): StageExit | null {
  const out = exit;
  exit = null;
  return out;
}

/** His button, while his figure is in it. Returns the unmount. */
export function mountCorner(next: CornerHost): () => void {
  corner = next;
  return () => {
    if (corner === next) corner = null;
  };
}

/** His figure stands in his corner, so that's where he has to come from. */
export const amrInCorner = (): boolean => corner !== null;

/** Ask him up from his corner. Null when there's nobody there to ask. */
export const callAmrUp = (spot: StageSpot, done: (there: boolean) => void): StageFlight | null =>
  corner?.flyTo(spot, done) ?? null;

/** Test-only. */
export function __resetStageForTests(): void {
  on = false;
  been = false;
  friends = [];
  exit = null;
  corner = null;
  listeners.clear();
}
