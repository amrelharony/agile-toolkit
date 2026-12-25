import { sameStored } from "./put-back";

/**
 * A form's `draft` with the fields nobody has typed in brought up to date.
 * An open edit form holds every field as it was when it opened, so saving it
 * put back what another tab, another device or an agent had changed since.
 * `was` is what the form last started from and `now` what it would start from
 * at this moment; a field that still reads as it did in `was` follows, one
 * that was edited stays as edited. The same object when nothing follows.
 */
export function followUntouched<D extends object>(draft: D, was: D, now: D): D {
  let out = draft;
  for (const k of Object.keys({ ...was, ...now }) as (keyof D)[]) {
    if (sameStored(was[k], now[k]) || !sameStored(draft[k], was[k])) continue;
    if (out === draft) out = { ...draft };
    out[k] = now[k];
  }
  return out;
}
