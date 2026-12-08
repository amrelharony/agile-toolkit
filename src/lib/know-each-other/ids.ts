/**
 * Know Each Other's ids, from one place: a person's row ("know_" plus 8),
 * a prompt's or branch's head ("k" plus 8 lower-case letters and digits, so
 * it always matches the sectioned kit's SECTION_ID_PATTERN), and an item
 * (an answer, a map item or a fact: 8 characters, as the kit mints them).
 *
 * The page, `set_prompts`, an accepted AI prompt and a reply import all
 * take new heads from `newKnowHeadId`. Pure and server-safe.
 */

import { customAlphabet, nanoid } from "nanoid";

const headPart = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 8);

/** A new prompt or branch id: "k" plus 8 of [0-9a-z]. */
export function newKnowHeadId(): string {
  return `k${headPart()}`;
}

/** A new person's row id. */
export function newKnowProfileId(): string {
  return `know_${nanoid(8)}`;
}

/** A new answer, map item or fact id. */
export function newKnowItemId(): string {
  return nanoid(8);
}
