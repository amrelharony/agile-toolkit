/**
 * Who made a board object: the `createdBy` / `createdByName` stamp every
 * new object carries from the client that made it.
 *
 * `createdBy` is the maker's room id (the same id its patches carry as
 * `by`, which receivers already record: diff-sync's `stamp`). The name is
 * for display only (who wrote a sticky): one line, no control or bidi
 * characters, at most MAX_AUTHOR_NAME_LEN, the rules the validator holds
 * every peer's copy to. A copy (paste, duplicate, a template, an import)
 * is a new object, made by whoever placed it, so it gets their stamp and
 * never keeps the original's.
 *
 * In private writing (lib/whiteboard/private-writing) the maker writes
 * privately (`privately`): each new sticky also carries `privateBy`, their
 * room id, a copy's too. A copy never keeps the original's: a teammate's
 * private note pasted is not theirs any more (the board leaves their
 * notes out of a copy: use-canvas-shortcuts).
 *
 * Pure: the board's author source (the canvas's presence identity) lives
 * in the canvas app and is passed in.
 */

import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { cleanName } from "@/lib/realtime/sanitize";
import { MAX_AUTHOR_NAME_LEN, MAX_ID_LEN } from "./object-validator";

/** The maker of new objects: its room id, and the name it goes by. */
export interface ObjectAuthor {
  id: string;
  name?: string;
  /** Writing privately (private writing is on): the stickies made are theirs alone to read. */
  privately?: boolean;
}

/** The fields a new object takes from its maker. */
export interface AuthorFields {
  createdBy?: string;
  createdByName?: string;
}

/**
 * What presence calls someone with no name of their own: not a name to
 * stamp, so the object carries none and a reader shows its own fallback.
 */
const NO_NAME = "Anonymous";

/**
 * A display name as an object carries it: whitespace collapsed, cut to
 * MAX_AUTHOR_NAME_LEN, or undefined for no name (blank, presence's
 * "Anonymous", or one with control or bidi characters).
 */
export function authorName(raw: unknown): string | undefined {
  const name = cleanName(raw, MAX_AUTHOR_NAME_LEN);
  return name === null || name === NO_NAME ? undefined : name;
}

/** The stamp for objects made by `author`; empty with none. */
export function authorFields(author?: ObjectAuthor | null): AuthorFields {
  if (!author || typeof author.id !== "string" || author.id.length === 0) return {};
  if (author.id.length > MAX_ID_LEN) return {};
  const name = authorName(author.name);
  return name ? { createdBy: author.id, createdByName: name } : { createdBy: author.id };
}

/** The private mark a new object of `type` takes from `author`: a sticky's, while they write privately. */
export function privateFields(
  type: WhiteboardObject["type"],
  author?: ObjectAuthor | null
): { privateBy?: string } {
  if (type !== "sticky" || !author?.privately) return {};
  const { createdBy } = authorFields(author);
  return createdBy ? { privateBy: createdBy } : {};
}

/**
 * `o` as a new object of `author`'s: the original's maker, last writer
 * and private mark dropped, the new maker's stamp in their place (none
 * without an author; receivers then record the sender, as for any object
 * without one), and their own private mark while they write privately.
 */
export function withAuthor<T extends WhiteboardObject>(o: T, author?: ObjectAuthor | null): T {
  const next: WhiteboardObject = { ...o };
  delete next.createdBy;
  delete next.createdByName;
  delete next.updatedBy;
  if (next.type === "sticky") delete next.privateBy;
  return { ...next, ...authorFields(author), ...privateFields(o.type, author) } as T;
}
