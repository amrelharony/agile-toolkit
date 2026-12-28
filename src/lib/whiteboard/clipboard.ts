/**
 * Copy / cut / paste / duplicate for whiteboard objects.
 *
 * Strategy: serialise to a JSON envelope under our schema name and stash
 * it on the system clipboard via `navigator.clipboard.writeText`. Pasting
 * reads the same text, recognises our envelope, and offsets all IDs +
 * positions so it doesn't collide with the original. Any other text is the
 * paste's to read (lib/whiteboard/paste-text): it never brings back an
 * older copy of the board's. Falls back to an internal in-memory buffer
 * only if the clipboard can't be read (Safari < 13.4, file:// pages,
 * browsers in incognito with permissions denied).
 */

import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { normalizedRect, rectCenter, rectUnion } from "@/lib/geometry/bbox";
import { isValidObject } from "./object-validator";
import { translateFlatPoints } from "./freehand";
import { withAuthor, type ObjectAuthor } from "./object-author";
import { restickCopy } from "@/lib/whiteboard/stuck-line";

const SCHEMA = "agile-toolkit/canvas-clipboard/v1";
/** How far a paste or a duplicate lands from its original, each way. */
export const PASTE_OFFSET = 24;

/**
 * Stable whiteboard-object id helper. Shared across clipboard /
 * templates / imports so we get a single source of truth.
 *
 * - Prefer `crypto.randomUUID()` (always 32 hex chars after stripping
 *   hyphens — collision-resistant on a busy board).
 * - Fall back to a timestamp-anchored hybrid that is always ≥ 16 chars
 *   total (Date.now is ~8 chars in base36 + padded 7-char random tail).
 *   The previous `Math.random().toString(36).slice(2, 11)` form could
 *   produce as little as 1 character when the random encoding was short.
 */
export function wbId(prefix = "wb"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9).padEnd(7, "0")}`;
}

interface ClipboardEnvelope {
  schema: typeof SCHEMA;
  objects: WhiteboardObject[];
  /**
   * A copy too big for the system clipboard writes only this mark there,
   * naming the in-memory buffer that holds it, so a paste in this tab
   * still finds it (and doesn't take older text for the paste instead).
   */
  buffered?: string;
}

/** What a paste found on the clipboard. */
export type ClipboardRead =
  /** A copy of the board's objects, placed as new ones. */
  | { kind: "objects"; objects: WhiteboardObject[] }
  /** Any other text, for lib/whiteboard/paste-text to read. */
  | { kind: "text"; text: string }
  | { kind: "none" };

/**
 * Validate one object from an untrusted source (clipboard, drag-drop, JSON
 * import). Returns the object cast to WhiteboardObject if it passes, else
 * null.
 *
 * Body delegates to {@link isValidObject} — the same shared validator the
 * realtime patch handler uses — so a payload hostile enough to be
 * rejected over the wire is ALSO rejected at paste time, and vice
 * versa. Without parity, an attacker can side-step the realtime guards
 * by encoding a malicious envelope and luring a user into pasting it.
 *
 * Image / embed `src` gets an extra URI-scheme whitelist on top of the
 * shared shape check — paste is a high-blast-radius surface for XSS
 * because the renderer will fetch the URL and the SVG export bakes it
 * into an attribute. The realtime path doesn't currently re-fetch a
 * remote peer's data URL, so this stricter check belongs here.
 *
 * This is the trust boundary between system-clipboard text and the
 * workspace store. Any object that survives this function is treated
 * as schema-clean.
 */
function validateClipboardObject(raw: unknown): WhiteboardObject | null {
  if (!isValidObject(raw) && !isFlatStroke(raw)) return null;
  // Image / embed URLs are the highest-risk path because the renderer
  // will fetch them and the SVG export will bake the URL into an
  // attribute. Apply the stricter clipboard-only URI whitelist.
  if (raw.type === "image" || raw.type === "embed") {
    if (typeof raw.src !== "string" || !isSafeUrl(raw.src)) return null;
  }
  // Connectors must reference known endpoint IDs but we don't check that
  // here — the id-remapping in readClipboardObjects already drops
  // connectors whose endpoints aren't in the paste set.
  return raw;
}

/**
 * A pen stroke held straight and level has no height, an upright one no
 * width, which isValidObject refuses in any drawn thing: such a line, fine
 * on its board, pasted nothing. Everything else about it is checked.
 */
function isFlatStroke(raw: unknown): raw is WhiteboardObject {
  const o = raw as WhiteboardObject | null;
  if (o?.type !== "freehand" || (o.w !== 0 && o.h !== 0)) return false;
  return isValidObject({ ...o, w: o.w === 0 ? 1 : o.w, h: o.h === 0 ? 1 : o.h });
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return true;
  // Whitelist of raster image data-URLs only. SVG data-URLs are an XSS
  // vector — embedded <script> tags execute when the SVG loads as an
  // image inside an <img> *or* an <object>, and our SVG export will
  // bake the entire data-URL into a `xlink:href` attribute. Allow only
  // formats that have no script-execution surface.
  if (/^data:image\/(png|jpe?g|webp|gif|avif)[;,]/i.test(trimmed)) return true;
  // Reject everything else: javascript:/vbscript:/data:text/html/
  // data:image/svg+xml/file:/etc.
  return false;
}

/**
 * `o` without what the room put on it: a dot vote's stamped count
 * (`dotVotes`, lib/whiteboard/dot-vote) and people's stamps
 * (lib/whiteboard/stamps). A copy (a paste, a duplicate, a saved
 * template) starts with neither, as they were for the original.
 */
export function withoutMarks<T extends WhiteboardObject>(o: T): T {
  const next = { ...o } as T & { dotVotes?: number };
  delete next.stamps;
  if (next.type === "sticky") delete next.dotVotes;
  return next;
}

let fallbackBuffer: ClipboardEnvelope | null = null;
// The mark of the copy too big for the system clipboard, while the buffer
// holds it.
let fallbackMark: string | null = null;
// The last copy didn't get onto the system clipboard.
let refused = false;

// Most browsers cap clipboard.writeText at a few MB; image-data-URLs can
// easily exceed that. We always populate the in-memory fallback first so
// same-tab paste keeps working even when the system clipboard write
// would fail or be silently truncated.
const CLIPBOARD_TEXT_LIMIT = 4 * 1024 * 1024; // 4 MB

export async function copyObjects(objects: readonly WhiteboardObject[]): Promise<void> {
  const env: ClipboardEnvelope = { schema: SCHEMA, objects: objects.map((o) => ({ ...o })) };
  fallbackBuffer = env;
  fallbackMark = null;
  refused = true;
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
  let serialised = JSON.stringify(env);
  if (serialised.length > CLIPBOARD_TEXT_LIMIT) {
    fallbackMark = wbId("clip");
    const mark: ClipboardEnvelope = { schema: SCHEMA, objects: [], buffered: fallbackMark };
    serialised = JSON.stringify(mark);
  }
  try {
    await navigator.clipboard.writeText(serialised);
    if (fallbackBuffer === env) refused = false;
  } catch {
    /* fall through — fallbackBuffer already holds the data */
  }
}

/**
 * The system clipboard's text, or null when it can't be read: no
 * Clipboard API, or reading it refused.
 */
async function readSystemText(): Promise<string | null> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.readText) return null;
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

/**
 * The images on the system clipboard, as files (a screenshot, a picture
 * copied from a page): none when it holds no image, or can't be read
 * (no Async Clipboard API, permission refused). Read only after its text,
 * which wins when it holds both.
 */
export async function readClipboardImages(): Promise<File[]> {
  const clip = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  if (!clip || typeof clip.read !== "function") return [];
  let items: readonly ClipboardItem[];
  try {
    items = await clip.read();
  } catch {
    return [];
  }
  const files: File[] = [];
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith("image/"));
    if (!type) continue;
    try {
      const blob = await item.getType(type);
      const ext = type.slice("image/".length).replace(/[^a-z0-9]/gi, "") || "png";
      files.push(new File([blob], `pasted-image.${ext}`, { type }));
    } catch {
      // One that can't be read is left out; the rest still paste.
    }
  }
  return files;
}

/**
 * Our envelope in `raw`, its objects validated, or null when `raw` is any
 * other text. An envelope left with nothing valid in it (or a mark of
 * another tab's buffer) is still ours: it pastes nothing, never its JSON.
 */
function parseEnvelope(raw: string): ClipboardEnvelope | null {
  // Cap the raw text size — protects against accidentally JSON.parse'ing
  // a huge non-canvas payload that happens to start with `{"schema":`.
  if (raw.length > CLIPBOARD_TEXT_LIMIT || !raw.trimStart().startsWith("{")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const p = parsed as Partial<ClipboardEnvelope> | null;
  if (!p || typeof p !== "object" || p.schema !== SCHEMA || !Array.isArray(p.objects)) return null;
  // Validate each object before trusting the envelope. Anything that
  // fails validation is filtered out silently — pasting a
  // partially-malicious envelope still preserves the clean items.
  const validated: WhiteboardObject[] = [];
  for (const candidate of p.objects as unknown[]) {
    const v = validateClipboardObject(candidate);
    if (v) validated.push(v);
  }
  const buffered = typeof p.buffered === "string" ? p.buffered : undefined;
  return { schema: SCHEMA, objects: validated, ...(buffered ? { buffered } : {}) };
}

/** Where and by whom pasted copies are placed. */
export interface PasteOptions {
  /** The clipboard's text, when a paste event brought it: nothing is read then. */
  text?: string;
  offsetIndex?: number;
  pasteAt?: { x: number; y: number };
  author?: ObjectAuthor | null;
}

/**
 * What a paste finds, read in this order: a copy of the board's objects
 * (our envelope on the system clipboard), then any other text there, and
 * the in-memory buffer only when the clipboard can't be read. Text that
 * isn't ours is never taken for an older copy of the board's.
 *
 * The objects come back as `placeCopies` places them.
 */
export async function readClipboard(
  targetBoardId: string,
  options: PasteOptions = {}
): Promise<ClipboardRead> {
  // A copy the clipboard refused is only in the buffer: a paste event would
  // bring what was there before it.
  const text =
    options.text !== undefined && !(refused && fallbackBuffer)
      ? options.text
      : await readSystemText();
  let env: ClipboardEnvelope | null;
  if (text === null) {
    env = fallbackBuffer;
  } else {
    env = parseEnvelope(text);
    if (!env) return text.trim().length > 0 ? { kind: "text", text } : { kind: "none" };
    if (env.objects.length === 0) {
      env = env.buffered !== undefined && env.buffered === fallbackMark ? fallbackBuffer : null;
    }
  }
  if (!env || env.objects.length === 0) return { kind: "none" };
  return { kind: "objects", objects: placeCopies(env.objects, targetBoardId, options) };
}

/**
 * Returns objects to paste at the new position: the clipboard's copy of
 * the board's objects (readClipboard), or none when it holds anything
 * else.
 */
export async function readClipboardObjects(
  targetBoardId: string,
  options: PasteOptions = {}
): Promise<WhiteboardObject[]> {
  const read = await readClipboard(targetBoardId, options);
  return read.kind === "objects" ? read.objects : [];
}

/**
 * Copies of `objects` to paste. IDs are regenerated; positions are offset
 * by `PASTE_OFFSET` from their original (and from any subsequent paste).
 * The caller is responsible for upserting them via the store action.
 *
 * If a target world point is supplied, the pasted bbox center lands at
 * that point (used by "paste here" right-click action).
 *
 * The copies are new objects, made by whoever pastes them (`author`): the
 * originals' maker and last writer don't come with them, nor a sticky's
 * stamped votes.
 */
function placeCopies(
  objects: readonly WhiteboardObject[],
  targetBoardId: string,
  options: PasteOptions
): WhiteboardObject[] {
  const offsetMult = options.offsetIndex ?? 1;
  let dx = PASTE_OFFSET * offsetMult;
  let dy = PASTE_OFFSET * offsetMult;
  if (options.pasteAt) {
    // Compute bbox center of source then derive dx/dy to land it on target.
    // A connector has no box of its own: it's stored at 0,0 with no size,
    // and counted here it stretched the box to the board's origin. The rest
    // through normalizedRect, as an up-left line has negative w/h.
    const boxes = objects.filter((o) => o.type !== "connector").map((o) => normalizedRect(o));
    if (boxes.length > 0) {
      const middle = rectCenter(boxes.reduce((a, b) => rectUnion(a, b)));
      dx = options.pasteAt.x - middle.x;
      dy = options.pasteAt.y - middle.y;
    }
  }

  // Remap connector endpoint IDs to the new pasted IDs so connectors
  // continue to land on their pasted copies (not the originals).
  const idMap = new Map<string, string>();
  for (const o of objects) idMap.set(o.id, wbId());
  const own = ownGroups(objects, idMap);

  const now = new Date().toISOString();
  return objects
    .map((o) => {
      const stamp = {
        id: idMap.get(o.id)!,
        boardId: targetBoardId,
        x: o.x + dx,
        y: o.y + dy,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      // Freehand ink lives in world-absolute `points` — without this the
      // pasted copy's ink renders exactly on top of the original while
      // its bbox sits at the offset position. Branched ternary (not a
      // conditional spread) so TS keeps the per-type narrowing — `card`
      // has a numeric `points` field.
      const next: WhiteboardObject = withAuthor(
        o.type === "freehand"
          ? withoutMarks({ ...o, ...stamp, points: translateFlatPoints(o.points, dx, dy) })
          : withoutMarks({ ...o, ...stamp }),
        options.author
      );
      own(next);
      restickCopy(next, (id) => idMap.get(id));
      if (next.type === "connector") {
        const mappedFrom = idMap.get(next.fromId);
        const mappedTo = idMap.get(next.toId);
        if (mappedFrom) next.fromId = mappedFrom;
        if (mappedTo) next.toId = mappedTo;
        // If the endpoint wasn't in the paste set, drop the connector.
        if (!mappedFrom || !mappedTo) return null;
      }
      return next;
    })
    .filter((x): x is WhiteboardObject => x !== null);
}

/**
 * Gives a copy the groups its set makes, in place: copies of a group are a
 * group of their own (sharing the original's, a click on either picked up
 * both), a mind map copied with its root is a map of its own, and a
 * copied node hangs from its parent's copy when that was copied too, as a
 * card is held by its kanban's copy.
 */
function ownGroups(
  objects: readonly WhiteboardObject[],
  idMap: ReadonlyMap<string, string>
): (copy: WhiteboardObject) => void {
  const groups = new Map<string, string>();
  const maps = new Map<string, string>();
  for (const o of objects) {
    if (o.type === "mindMapNode" && !o.parentNodeId) maps.set(o.mindMapId, wbId());
  }
  return (copy) => {
    if (copy.groupId) {
      const own = groups.get(copy.groupId) ?? wbId();
      groups.set(copy.groupId, own);
      copy.groupId = own;
    }
    if (copy.frameId) copy.frameId = idMap.get(copy.frameId) ?? copy.frameId;
    if (copy.type === "mindMapNode") {
      copy.mindMapId = maps.get(copy.mindMapId) ?? copy.mindMapId;
      if (copy.parentNodeId) copy.parentNodeId = idMap.get(copy.parentNodeId) ?? copy.parentNodeId;
    }
  };
}

/**
 * Synchronous duplicate — used by Cmd+D, and by Alt-drag with no
 * `offset`. Bypasses the system clipboard. The copies are `author`'s, as a
 * paste's are, with no stamped votes.
 */
export function duplicateObjects(
  objects: readonly WhiteboardObject[],
  targetBoardId: string,
  author?: ObjectAuthor | null,
  offset: number = PASTE_OFFSET
): WhiteboardObject[] {
  const idMap = new Map<string, string>();
  for (const o of objects) idMap.set(o.id, wbId());
  const own = ownGroups(objects, idMap);
  const now = new Date().toISOString();
  return objects.map((o) => {
    const stamp = {
      id: idMap.get(o.id)!,
      boardId: targetBoardId,
      x: o.x + offset,
      y: o.y + offset,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    // Same world-absolute freehand `points` translation as paste — see
    // readClipboardObjects above.
    const next: WhiteboardObject = withAuthor(
      o.type === "freehand"
        ? withoutMarks({ ...o, ...stamp, points: translateFlatPoints(o.points, offset, offset) })
        : withoutMarks({ ...o, ...stamp }),
      author
    );
    own(next);
    restickCopy(next, (id) => idMap.get(id));
    if (next.type === "connector") {
      const mappedFrom = idMap.get(next.fromId) ?? next.fromId;
      const mappedTo = idMap.get(next.toId) ?? next.toId;
      next.fromId = mappedFrom;
      next.toId = mappedTo;
    }
    return next;
  });
}
