/**
 * Trouble: something went wrong a moment ago (a failed action, a lost
 * connection, someone stuck, a crashed page). Amr's light-hearted pastimes
 * (the knowing look with the ahwa cup) keep out of the next few minutes, and
 * so does his goodbye.
 *
 * It is one of the companion scenes' rules (docs/mascot/companion-scenes.json,
 * N01–N10; the clips are in components/agent/mascot/engine/scenes.ts). The
 * Quiet hold's own code is in use-quiet-companion.ts.
 */

/** The held scene while the visitor's own Quiet lasts (engine/scenes.ts: quiet). */
export const QUIET_HOLD = "scene:quiet" as const;
/** Scenes kept away from trouble: a shared chuckle doesn't follow a failure. */
export const CALM_AFTER_TROUBLE: readonly string[] = ["ahwa"];

/** Trouble keeps the light-hearted scenes away this long. */
export const TROUBLE_MS = 5 * 60_000;

let troubleAt = -Infinity;

/** Something just went wrong (or someone seems stuck). */
export function noteTrouble(at: number = Date.now()): void {
  troubleAt = at;
}

/** Whether something went wrong in the last few minutes, or still shows. */
export function troubleRecent(now: number = Date.now()): boolean {
  return troubleShown > 0 || now - troubleAt < TROUBLE_MS;
}

let troubleShown = 0;

/** Something wrong stays on screen (a crashed tool's page): trouble lasts while it does. */
export function showTrouble(on: boolean): void {
  troubleShown = Math.max(0, troubleShown + (on ? 1 : -1));
  noteTrouble();
}

/** For tests: forget any trouble. */
export function resetCompanion(): void {
  troubleAt = -Infinity;
  troubleShown = 0;
}
