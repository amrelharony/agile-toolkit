import { InkArt } from "@/components/ink/ink-art";
import { Nib } from "@/components/ink/diagram";
import { PersonBadge, personPaint } from "@/components/ink/person-badge";
import { draftBox, draftLine } from "@/lib/ink/draft";
import { CAST_ART } from "@/lib/ink/drawings/options/meet-the-cast";
import { seedFrom } from "@/lib/ink/rng";
import type { CastCard } from "@/lib/vip/cast";
import { cn } from "@/lib/utils";

/**
 * A colleague's own thing, drawn from the words on their card. Somebody without
 * one is their initials, as everywhere else. Decorative: the name is beside it.
 */
export function CastThing({
  card,
  rich = false,
  className,
}: {
  card: Pick<CastCard, "id" | "name">;
  rich?: boolean;
  className?: string;
}) {
  const art = CAST_ART[card.id];
  return art ? (
    <InkArt drawing={art} still rich={rich} className={cn("shrink-0", className)} />
  ) : (
    // Off paper, as the drawings are.
    <PersonBadge name={card.name} className={cn("print:hidden", className)} />
  );
}

const SLOT = draftBox(4, 11, 48, 10, { seed: 5, r: 5 });
const STRAP = "M18.8 -8.6L37 -9.2L36.4 16.6Q28 18.6 19.8 17Z";

/**
 * The strap a staff badge hangs from, through the slot in the top of the card. Not
 * on paper: it stands over the edge, which can be the end of the sheet before.
 */
export function BadgeStrap({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 56 24"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute left-1/2 top-0 h-6 w-14 -translate-x-1/2 overflow-visible print:hidden"
    >
      <path d={SLOT} fill="var(--bg)" />
      <path d={STRAP} className="ink-paint ink-fill-paper" />
      <path d={STRAP} className={`ink-paint ink-fill-${personPaint(name)}`} />
      <Nib d={SLOT} width={1.8} seed={5} />
      <Nib d={STRAP} width={1.8} seed={9} />
    </svg>
  );
}

/** The line the name is written on, as long as its place. */
export function NameLine({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 300 6"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none mt-1 block h-1.5 w-full"
    >
      <Nib d={draftLine(1, 3, 298, 3, { seed: seedFrom(name), bow: 1.6 })} width={2.2} tone="sub" />
    </svg>
  );
}

const KNOT = "M12 5.6Q18.6 5.4 18.8 12Q18.6 18.8 12 18.6Q5.4 18.4 5.4 12Q5.4 5.8 12 5.6Z";

/** The knot halfway along a string, where two colleagues pull against each other. */
export function Knot({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className={cn("pointer-events-none absolute", className)}
    >
      <path d={KNOT} className="ink-paint ink-fill-paper" />
      <path d={KNOT} className="ink-paint ink-fill-warning" />
      <Nib d={KNOT} width={2.2} seed={3} />
      <Nib d="M8.2 6.8Q14.4 9.6 15.8 17.6" width={2} seed={4} />
      <Nib d="M5.8 13.2Q10.4 13.6 11.6 18.4M12.8 5.8Q17 8 18.6 11.4" width={2} seed={5} />
    </svg>
  );
}
