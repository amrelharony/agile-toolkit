/**
 * Earlier versions of a board, kept in this browser (IndexedDB, which has
 * room the workspace's localStorage hasn't): how the board stood when it
 * was opened, every ten minutes of work, and just before a lot was deleted
 * or an earlier version put back (hooks/use-board-versions decides when).
 *
 * - `versions` holds what the list shows: when, why, how much, and the
 *   board's boxes for a small picture. `contents` holds the objects, read
 *   only when a version is looked at. `pictures` holds each photo once,
 *   however many versions it's in.
 * - `keepVersions` thins them out as they age, so a board takes MAX_KEPT
 *   at most.
 * - It stays on this device: not in a backup, a share link or the cloud,
 *   and it goes when the browser's data is cleared (clear-local-data).
 *
 * Every function here resolves, to nothing where the browser has no
 * IndexedDB or won't open it: a board works the same without its versions.
 */
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { BOARD_VERSIONS_DB } from "@/lib/utils/local-databases";

/** Why a version was kept. */
export type VersionReason = "opened" | "work" | "deleted" | "restored";

/** A box of the board's small picture: x, y, w, h, and its colour's place in `colors`. */
export type VersionBox = [x: number, y: number, w: number, h: number, color: number];

export interface BoardVersion {
  id: string;
  boardId: string;
  /** When, epoch ms. */
  at: number;
  why: VersionReason;
  /** How many objects it holds, and for "deleted", how many went just after. */
  count: number;
  gone?: number;
  /** What tells it from the board as it is (signOf). */
  sign: string;
  boxes: VersionBox[];
  colors: string[];
  /** The photos its contents need. */
  pictures: string[];
}

/** Most versions one board keeps. */
export const MAX_KEPT = 40;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** What changes when any object of the board does. */
export function signOf(objects: readonly WhiteboardObject[]): string {
  let a = 0;
  let b = 0;
  for (const o of objects) {
    let h = 2166136261;
    const text = `${o.id}:${o.version}`;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    a = (a + (h >>> 0)) % 4294967291;
    b ^= h;
  }
  return `${objects.length}.${a}.${b >>> 0}`;
}

/**
 * Which of `versions` stay at `now`: all of the last two hours', one an
 * hour for a day, one a day after that, the newest MAX_KEPT of those. The
 * ones from before a delete or a restore count as their hour's or day's.
 */
export function keepVersions(
  versions: readonly Pick<BoardVersion, "id" | "at" | "why">[],
  now: number
): Set<string> {
  const newest = versions.slice().sort((x, y) => y.at - x.at);
  const weight = (v: { why: VersionReason }) =>
    v.why === "deleted" || v.why === "restored" ? 1 : 0;
  const slots = new Map<string, { id: string; at: number; why: VersionReason }>();
  for (const v of newest) {
    const age = now - v.at;
    const slot =
      age < 2 * HOUR
        ? v.id
        : age < DAY
          ? `h${Math.floor(v.at / HOUR)}`
          : `d${Math.floor(v.at / DAY)}`;
    const held = slots.get(slot);
    if (!held || weight(v) > weight(held)) slots.set(slot, v);
  }
  return new Set(
    Array.from(slots.values())
      .sort((x, y) => y.at - x.at)
      .slice(0, MAX_KEPT)
      .map((v) => v.id)
  );
}

/** Most boxes in a small picture: a phone draws forty of them in the list. */
const MAX_BOXES = 160;

const fillOf = (o: WhiteboardObject): string => {
  const r = o as unknown as { color?: unknown; fill?: unknown; stroke?: unknown };
  if (o.type === "image" || o.type === "embed") return "photo";
  for (const c of [r.color, r.fill, r.stroke]) {
    if (typeof c === "string" && c !== "" && c !== "none" && c !== "transparent") return c;
  }
  return "plain";
};

/** The board as boxes, back to front: the largest ones when there are too many. */
export function boxesOf(objects: readonly WhiteboardObject[]): {
  boxes: VersionBox[];
  colors: string[];
} {
  const drawn = objects.filter((o) => o.type !== "connector" && o.w > 0 && o.h > 0);
  const kept = new Set(
    drawn
      .slice()
      .sort((a, b) => b.w * b.h - a.w * a.h)
      .slice(0, MAX_BOXES)
  );
  const colors: string[] = [];
  const boxes = drawn
    .filter((o) => kept.has(o))
    // A frame or a table stands behind what is on it.
    .sort((a, b) => Number(b.type === "frame") - Number(a.type === "frame") || a.z - b.z)
    .map((o): VersionBox => {
      const fill = o.type === "frame" ? "frame" : fillOf(o);
      let at = colors.indexOf(fill);
      if (at < 0) at = colors.push(fill) - 1;
      return [Math.round(o.x), Math.round(o.y), Math.round(o.w), Math.round(o.h), at];
    });
  return { boxes, colors };
}

/** How `then` differs from the board `now`, by object. */
export function versionDiff(
  then: readonly WhiteboardObject[],
  now: readonly WhiteboardObject[]
): { added: number; deleted: number; changed: number } {
  const was = new Map(then.map((o) => [o.id, o.version]));
  let added = 0;
  let changed = 0;
  for (const o of now) {
    const v = was.get(o.id);
    if (v === undefined) added += 1;
    else if (v !== o.version) changed += 1;
    was.delete(o.id);
  }
  return { added, changed, deleted: was.size };
}

// ─── The database ────────────────────────────────────────────────────────

/** A photo this long is kept apart, once. */
const LONG_SRC = 2_000;
const PICTURE = "picture:";

/** A name for a photo: its length and a hash of all of it. */
function pictureKey(src: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${src.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

let opened: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  opened ??= new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(BOARD_VERSIONS_DB, 1);
    } catch {
      // No IndexedDB, or blocked.
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("versions", { keyPath: "id" }).createIndex("board", "boardId");
      db.createObjectStore("contents", { keyPath: "id" });
      db.createObjectStore("pictures", { keyPath: "key" });
    };
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => {
        opened = null;
      };
      // Another tab is clearing this browser's data: let it.
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return opened.then((db) => {
    // One that didn't open is tried again the next time.
    if (!db) opened = null;
    return db;
  });
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });

/** A board's versions, newest first. */
export async function listVersions(boardId: string): Promise<BoardVersion[]> {
  try {
    const db = await database();
    if (!db) return [];
    const index = db.transaction("versions").objectStore("versions").index("board");
    const all = (await result(index.getAll(boardId))) as BoardVersion[];
    return all.sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

/** A version's objects, or null when it's gone. */
export async function openVersion(id: string): Promise<WhiteboardObject[] | null> {
  try {
    const db = await database();
    if (!db) return null;
    const tx = db.transaction(["contents", "pictures"]);
    const held = (await result(tx.objectStore("contents").get(id))) as
      | { objects: WhiteboardObject[] }
      | undefined;
    if (!held) return null;
    const pictures = tx.objectStore("pictures");
    const out: WhiteboardObject[] = [];
    for (const o of held.objects) {
      if (o.type !== "image" || !o.src.startsWith(PICTURE)) {
        out.push(o);
        continue;
      }
      const picture = (await result(pictures.get(o.src.slice(PICTURE.length)))) as
        | { src: string }
        | undefined;
      out.push({ ...o, src: picture?.src ?? "" });
    }
    return out;
  } catch {
    return null;
  }
}

/** Deletes `ids`, and the photos no version needs any more. */
async function dropVersions(db: IDBDatabase, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const tx = db.transaction(["versions", "contents", "pictures"], "readwrite");
  const versions = tx.objectStore("versions");
  for (const id of ids) {
    versions.delete(id);
    tx.objectStore("contents").delete(id);
  }
  const left = (await result(versions.getAll())) as BoardVersion[];
  const needed = new Set(left.flatMap((v) => v.pictures));
  const pictures = tx.objectStore("pictures");
  for (const key of (await result(pictures.getAllKeys())) as string[]) {
    if (!needed.has(key)) pictures.delete(key);
  }
  await finished(tx);
}

/**
 * Keeps the board as `objects` has it. Null when it is what the newest
 * version holds already, or can't be kept.
 */
export async function keepVersion(
  boardId: string,
  objects: readonly WhiteboardObject[],
  why: VersionReason,
  opts: { now?: number; gone?: number } = {}
): Promise<BoardVersion | null> {
  try {
    const db = await database();
    if (!db) return null;
    const before = await listVersions(boardId);
    const sign = signOf(objects);
    if (before[0]?.sign === sign) return null;
    const now = opts.now ?? Date.now();
    const pictures = new Map<string, string>();
    const held = objects.map((o) => {
      if (o.type !== "image" || o.src.length < LONG_SRC) return o;
      const key = pictureKey(o.src);
      pictures.set(key, o.src);
      return { ...o, src: PICTURE + key };
    });
    const version: BoardVersion = {
      id: `${boardId}:${now}:${sign}`,
      boardId,
      at: now,
      why,
      count: objects.length,
      ...(opts.gone ? { gone: opts.gone } : {}),
      sign,
      ...boxesOf(objects),
      pictures: Array.from(pictures.keys()),
    };
    const tx = db.transaction(["versions", "contents", "pictures"], "readwrite");
    tx.objectStore("versions").put(version);
    tx.objectStore("contents").put({ id: version.id, objects: held });
    pictures.forEach((src, key) => tx.objectStore("pictures").put({ key, src }));
    await finished(tx);
    const all = [version, ...before];
    const keep = keepVersions(all, now);
    await dropVersions(
      db,
      all.filter((v) => !keep.has(v.id)).map((v) => v.id)
    );
    return version;
  } catch {
    // Full, or the page is going: the board itself is kept elsewhere.
    return null;
  }
}

/** How long the versions of a board that went missing stay, ms. */
const MISSING_FOR = 30 * DAY;

async function forget(which: (v: BoardVersion) => boolean): Promise<void> {
  try {
    const db = await database();
    if (!db) return;
    const all = (await result(
      db.transaction("versions").objectStore("versions").getAll()
    )) as BoardVersion[];
    await dropVersions(
      db,
      all.filter(which).map((v) => v.id)
    );
  } catch {
    // Left for the next time.
  }
}

/** Forgets a board that was deleted. */
export function forgetBoard(boardId: string): Promise<void> {
  return forget((v) => v.boardId === boardId);
}

/**
 * Forgets boards that aren't in the workspace (`boardIds`), a month on: one
 * can be missing because it hasn't synced yet, or was deleted elsewhere.
 */
export function forgetMissingBoards(boardIds: readonly string[], now = Date.now()): Promise<void> {
  const here = new Set(boardIds);
  return forget((v) => !here.has(v.boardId) && now - v.at > MISSING_FOR);
}
