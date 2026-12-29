import { useMemo, type ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { WAX_SEAL } from "@/lib/ink/drawings/options/working-agreement";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import type { CharterRule } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { signatories, type Signatory } from "./charter";
import { signatureOf } from "./marks";

const EYE = nib(ring(5.6, 5.6, 2.9, 2.9, -2.2, 0.3), 1.7, 2);

const CORNERS = [
  "left-1 top-1",
  "right-1 top-1 -scale-x-100",
  "bottom-1 left-1 -scale-y-100",
  "bottom-1 right-1 -scale-100",
] as const;

/** The certificate's inner line, stepping in at each corner round a small ring. */
function Frame() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-text">
      <span className="absolute inset-x-[22px] top-1 h-px bg-text" />
      <span className="absolute inset-x-[22px] bottom-1 h-px bg-text" />
      <span className="absolute inset-y-[22px] left-1 w-px bg-text" />
      <span className="absolute inset-y-[22px] right-1 w-px bg-text" />
      {CORNERS.map((place) => (
        <svg
          key={place}
          viewBox="0 0 18 18"
          className={cn("absolute h-[18px] w-[18px] overflow-visible", place)}
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d="M18 0.5A17.5 17.5 0 0 1 0.5 18"
            strokeWidth={1}
          />
          <path className="ink-fill-ink" d={EYE} />
        </svg>
      ))}
    </span>
  );
}

const SWASH = nib("M2 8.4Q18 2 34 7.6Q46 11.8 50 6.6Q51.6 2.6 47.4 2.6Q43.8 3.6 46 7.4", 2, 3);

function Swash({ turned = false }: { turned?: boolean }) {
  return (
    <svg
      viewBox="0 0 54 14"
      className={cn("h-3.5 w-[54px] shrink-0 max-sm:w-9", turned && "-scale-x-100")}
      focusable="false"
    >
      <path className="ink-fill-ink" d={SWASH} />
    </svg>
  );
}

function SignatureLine({ name, signed }: Signatory) {
  const hand = useMemo(() => (signed ? signatureOf(name) : null), [name, signed]);
  return (
    <span className="flex w-[5.75rem] min-w-0 flex-col" data-signed={signed}>
      <svg viewBox="0 0 92 32" className="h-8 w-full" focusable="false">
        {hand && <path className="ink-rule ink-tone-accent2" d={hand} strokeWidth={2} />}
        <path
          className="ink-rule ink-tone-sub"
          d="M1 29.6Q46 28.6 91 29.8"
          strokeWidth={1.5}
          strokeDasharray={hand ? undefined : "3 3.4"}
        />
      </svg>
      <span className="truncate text-xs text-sub">{name}</span>
    </span>
  );
}

/** As many lines as fit under a charter; the rest are a number. */
const LINES = 12;

/**
 * The rules as the charter they make: a framed page with the team's name over them and the
 * team's signatures under them. Somebody's line is signed only once they have consented to
 * every rule, and the page is sealed only once everybody has. What is drawn is hidden from
 * a screen reader: each rule says who consented.
 */
export function CharterSheet({
  name,
  rules,
  roster,
  children,
}: {
  name?: string;
  rules: readonly CharterRule[];
  roster: readonly { name: string }[];
  children: ReactNode;
}) {
  const { people, sealed } = useMemo(() => signatories(rules, roster), [rules, roster]);
  const shown = people.length > LINES ? people.slice(0, LINES - 1) : people;
  return (
    <div className="relative bg-card px-4 pb-7 pt-7 max-sm:-mx-3 sm:px-8" data-charter="">
      <Frame />
      <div aria-hidden="true" className="mb-6 flex items-center justify-center gap-3 text-text">
        <Swash />
        {name && (
          <span className="line-clamp-2 min-w-0 text-balance break-words text-center font-display text-xl leading-tight">
            {name}
          </span>
        )}
        <Swash turned />
      </div>
      {children}
      {people.length > 0 && (
        <div
          aria-hidden="true"
          className="mt-8 flex items-end gap-4 max-sm:flex-col-reverse max-sm:items-center"
        >
          <span className="flex min-w-0 flex-1 flex-wrap justify-center gap-x-5 gap-y-3">
            {shown.map((p, i) => (
              <SignatureLine key={`${p.name}-${i}`} {...p} />
            ))}
            {people.length > shown.length && (
              <span className="self-end text-xs text-sub">+{people.length - shown.length}</span>
            )}
          </span>
          {sealed && <InkArt drawing={WAX_SEAL} still rich prints className="h-20 w-20 shrink-0" />}
        </div>
      )}
    </div>
  );
}
