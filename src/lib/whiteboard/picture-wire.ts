/**
 * Pictures on the wire. A live room's message has a size limit (256 KB on
 * Supabase's free plan) and a bigger one is dropped without a word, so a
 * board goes out in runs that fit, notes first; and a picture teammates
 * already have goes without itself: moving a photo sends where it is, not
 * 200 KB ten times a second.
 *
 * Pure: use-canvas-room does the sending.
 */
import type { WhiteboardImage, WhiteboardObject } from "@/lib/stores/workspace-types";

/** Most characters of JSON one message carries, its envelope left room for. One bigger object goes alone. */
export const WIRE_CHARS = 230_000;
/** A picture shorter than this goes whole every time (a link, an icon). */
const SHORT_SRC = 2_000;

/** A picture object without its picture, and what the picture was. */
export type MovedPicture = Omit<WhiteboardImage, "src"> & { srcKey: string };

/** Tells one picture from another without sending it: its length, and characters from all along it. */
export function srcKey(src: string): string {
  const step = Math.max(1, Math.floor(src.length / 24));
  let picked = "";
  for (let i = src.length - 1; i >= 0 && picked.length < 24; i -= step) picked += src[i];
  return `${src.length}:${picked}`;
}

/** Characters `o` takes in a message, two or three for each outside ASCII. */
export function weight(o: WhiteboardObject): number {
  if (o.type === "image" && o.src.length > SHORT_SRC) return o.src.length + 1_000;
  const json = JSON.stringify(o);
  let more = 0;
  for (let i = 0; i < json.length; i++) if (json.charCodeAt(i) > 0x7f) more += 2;
  return json.length + more;
}

/** Whether `o` carries a picture worth waiting for: these go after everything else. */
const heavy = (o: WhiteboardObject) => o.type === "image" && o.src.length > SHORT_SRC;

/**
 * `list` in messages of at most `maxItems` objects and WIRE_CHARS, the
 * pictures last. Each is measured, however few there are: a pen stroke, a
 * table or a long description is as heavy as hundreds of notes, and a
 * message over the limit reaches nobody. One object is its own run.
 */
export function wireRuns(
  list: readonly WhiteboardObject[],
  maxItems: number
): { objects: WhiteboardObject[]; pictures: boolean }[] {
  const pictures = list.filter(heavy);
  if (pictures.length === 0 && list.length <= 1) {
    return [{ objects: list.slice(), pictures: false }];
  }
  const out: { objects: WhiteboardObject[]; pictures: boolean }[] = [];
  const pack = (objects: readonly WhiteboardObject[], isPictures: boolean) => {
    let run: WhiteboardObject[] = [];
    let size = 0;
    for (const o of objects) {
      const w = weight(o);
      if (run.length > 0 && (run.length >= maxItems || size + w > WIRE_CHARS)) {
        out.push({ objects: run, pictures: isPictures });
        run = [];
        size = 0;
      }
      run.push(o);
      size += w;
    }
    if (run.length > 0) out.push({ objects: run, pictures: isPictures });
  };
  pack(pictures.length === 0 ? list : list.filter((o) => !heavy(o)), false);
  pack(pictures, true);
  return out;
}

/**
 * A change's objects, parted: those that go whole, and the pictures whose
 * object changed while the picture itself is what teammates were last told
 * (`replaced`, Differ.diff's).
 */
export function partMoved(
  upserted: readonly WhiteboardObject[],
  replaced: readonly WhiteboardObject[]
): { whole: WhiteboardObject[]; moved: MovedPicture[] } {
  const told = new Map(replaced.map((o) => [o.id, o]));
  const whole: WhiteboardObject[] = [];
  const moved: MovedPicture[] = [];
  for (const o of upserted) {
    const was = told.get(o.id);
    if (o.type === "image" && heavy(o) && was?.type === "image" && was.src === o.src) {
      const { src, ...rest } = o;
      moved.push({ ...rest, srcKey: srcKey(src) });
    } else whole.push(o);
  }
  return { whole, moved };
}

/**
 * `moved` with the pictures this client has (`pictureOf`, by object id).
 * One it hasn't got, or has another of, is left out: the next heartbeat
 * shows it behind, and it asks for the whole object.
 */
export function withPictures(
  moved: readonly MovedPicture[],
  pictureOf: (id: string) => string | undefined
): WhiteboardImage[] {
  const out: WhiteboardImage[] = [];
  for (const { srcKey: key, ...rest } of moved) {
    const src = pictureOf(rest.id);
    if (src !== undefined && srcKey(src) === key) out.push({ ...rest, src });
  }
  return out;
}
