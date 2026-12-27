import { sameStored } from "./put-back";

/**
 * The record `now` with what an edit form changed written over it. The form
 * holds every field as it was when it opened, so saving all of them put back
 * the old value of a field changed since in another tab, or by an agent.
 * Only the fields that read otherwise in `edited` than in `opened` are
 * written; one edited to nothing goes.
 */
export function editedOver<T extends object>(now: T, opened: T, edited: T): T {
  const out: Partial<T> = { ...now };
  for (const k of Object.keys({ ...opened, ...edited }) as (keyof T)[]) {
    if (sameStored(opened[k], edited[k])) continue;
    if (edited[k] === undefined) delete out[k];
    else out[k] = edited[k];
  }
  return out as T;
}
