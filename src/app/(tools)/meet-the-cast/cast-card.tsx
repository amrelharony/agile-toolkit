"use client";

import { Fragment, type ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { InkArt } from "@/components/ink/ink-art";
import { AmrPortrait } from "@/components/vip/amr-portrait";
import { BEST, TOO_FAR, WANTS } from "@/lib/ink/drawings/options/meet-the-cast";
import type { InkDrawing } from "@/lib/ink/types";
import { castAnchor, hookTargets, type CastCard as CastCardData } from "@/lib/vip/cast";
import { BadgeStrap, CastThing, Knot, NameLine } from "./pictures";

/** Every card has one id for its heading, so a link between cards can land on it. */
export const castHeadingId = (id: string) => `${castAnchor(id)}-name`;

function CardFact({
  label,
  art,
  children,
}: {
  label: string;
  art: InkDrawing;
  children: ReactNode;
}) {
  return (
    <div className="relative pl-10 print:pl-0">
      <dt className="text-xs font-semibold uppercase tracking-wider text-sub">
        <InkArt drawing={art} still className="absolute left-0 top-0 size-8" />
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-text">{children}</dd>
    </div>
  );
}

/**
 * One colleague, in the bible's words, as a staff badge. Shared with Which
 * Colleague Are You?, so a result is the same card anyone can read here. `cast`
 * puts each named colleague's own thing beside the name, and `onOpen` makes the
 * name a link; without them it stays plain text.
 */
export function CastCardView({
  card,
  cast = [],
  onOpen,
}: {
  card: CastCardData;
  cast?: readonly CastCardData[];
  onOpen?: (id: string) => void;
}) {
  return (
    <Card id={castAnchor(card.id)} className="relative h-full scroll-mt-10">
      <BadgeStrap name={card.name} />
      <CardContent className="space-y-4 p-4 pt-9 sm:p-5 sm:pt-9 print:pt-4">
        {/* The figure's place: Amr's portrait, and everybody else's own thing. */}
        <div className="flex items-center gap-3">
          {card.name === "Amr" ? (
            <AmrPortrait />
          ) : (
            <CastThing card={card} rich className="size-16 text-base" />
          )}
          <div className="min-w-0 flex-1">
            <h2
              id={castHeadingId(card.id)}
              tabIndex={-1}
              className="font-display text-lg font-semibold text-text focus-visible:outline-none"
            >
              {card.name}
            </h2>
            <NameLine name={card.name} />
          </div>
        </div>
        <dl className="space-y-3">
          <CardFact label="Wants to" art={WANTS}>
            {card.human_want}
          </CardFact>
          <CardFact label="At their best" art={BEST}>
            {card.strength}
          </CardFact>
          <CardFact label="When it goes too far" art={TOO_FAR}>
            {card.overused_strength}
          </CardFact>
        </dl>
        {card.relationship_hooks.length > 0 ? (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sub">
              Relationships
            </h3>
            {/* A string from this card to each colleague it names, with a knot in it. */}
            <ul className="ink-tree mt-2 list-none space-y-2 pl-9 [--twig:2rem]">
              {card.relationship_hooks.map((hook) => {
                const targets = hookTargets(hook, cast);
                return (
                  <li key={hook.with} className="pb-1 text-sm text-text">
                    <Knot className="-left-6 top-[0.65rem] size-6" />
                    {targets.length > 0 ? (
                      <span className="flex flex-wrap items-center gap-x-2">
                        {targets.map((target, i) => (
                          <Fragment key={target.id}>
                            {i > 0 ? <span>{" or "}</span> : null}
                            {onOpen ? (
                              <a
                                href={`#${castAnchor(target.id)}`}
                                className="inline-flex min-h-11 items-center gap-2 font-medium"
                                onClick={(e) => {
                                  e.preventDefault();
                                  onOpen(target.id);
                                }}
                              >
                                <CastThing card={target} className="size-10" />
                                <span className="underline">{target.name}</span>
                              </a>
                            ) : (
                              <span className="inline-flex min-h-11 items-center gap-2 font-medium">
                                <CastThing card={target} className="size-10" />
                                {target.name}
                              </span>
                            )}
                          </Fragment>
                        ))}
                      </span>
                    ) : (
                      <span className="flex min-h-11 items-center font-medium">{hook.with}</span>
                    )}
                    <span className="block text-sub">{hook.collision}</span>
                    {hook.advance ? <span className="block text-sub">{hook.advance}</span> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
