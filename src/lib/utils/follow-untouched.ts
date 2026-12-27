import { sameStored } from "./put-back";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A form's `draft` with the fields nobody has typed in brought up to date.
 * An open edit form holds every field as it was when it opened, so saving it
 * put back what another tab, another device or an agent had changed since.
 * `was` is what the form last started from and `now` what it would start from
 * at this moment; a field that still reads as it did in `was` follows, one
 * that was edited stays as edited. A field that is itself a record (an answer
 * per question) goes answer by answer. The same object when nothing follows.
 */
export function followUntouched<D extends object>(draft: D, was: D, now: D): D {
  let out = draft;
  for (const k of Object.keys({ ...was, ...now }) as (keyof D)[]) {
    if (sameStored(was[k], now[k])) continue;
    const [d, w, n] = [draft[k], was[k], now[k]];
    const next =
      isRecord(d) && isRecord(w) && isRecord(n)
        ? (followUntouched(d, w, n) as D[keyof D])
        : sameStored(d, w)
          ? n
          : d;
    if (next === d) continue;
    if (out === draft) out = { ...draft };
    out[k] = next;
  }
  return out;
}
