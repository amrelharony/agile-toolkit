"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, Users } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { castAnchor, filterCast, type CastCard } from "@/lib/vip/cast";
import { CastCardView, castHeadingId } from "./cast-card";
import { squadArt } from "@/lib/ink/drawings/pages/squad";
import { AMR_NO_MATCH_SEARCH } from "@/lib/mascot/pictures/no-match-search";

/** As many cards in a row as fit at a width that holds their names, and three at most. */
const CARDS_GRID =
  "grid list-none gap-4 md:grid-cols-[repeat(auto-fill,minmax(max(19rem,30%),1fr))]";

/**
 * The cast as cards: what each colleague wants, does well and overdoes, and who
 * they collide with. Filter by name, and a relationship links to the other card.
 */
export function MeetTheCastClient({ cast }: { cast: readonly CastCard[] }) {
  const [query, setQuery] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const shown = useMemo(() => filterCast(cast, query), [cast, query]);

  // The other card may be filtered out, so the filter clears first and the jump
  // waits until the card is back on the page.
  useEffect(() => {
    if (!opening) return;
    setOpening(null);
    document.getElementById(castAnchor(opening))?.scrollIntoView?.({ block: "start" });
    document.getElementById(castHeadingId(opening))?.focus({ preventScroll: true });
  }, [opening]);

  const open = (id: string) => {
    setQuery("");
    setOpening(id);
  };

  return (
    <ToolPageWrapper
      art={squadArt}
      title="Meet the Cast"
      description="Capable colleagues and familiar habits: what each of them wants, does well and sometimes overdoes, and how they get along."
    >
      <div className="space-y-4">
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <Field label="Filter by name" className="max-w-sm">
            {(control) => (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sub"
                  aria-hidden="true"
                />
                <Input
                  {...control}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9"
                  autoComplete="off"
                />
              </div>
            )}
          </Field>
        </ReadyFieldset>
        <p className="text-sm text-sub" role="status">
          {shown.length === cast.length
            ? `${cast.length} colleagues`
            : `${shown.length} of ${cast.length} colleagues`}
        </p>
        {shown.length === 0 ? (
          <EmptyState
            picture={AMR_NO_MATCH_SEARCH}
            icon={Users}
            action={
              <Button type="button" variant="outline" onClick={() => setQuery("")}>
                Show everyone
              </Button>
            }
          >
            <p>No colleague has that name.</p>
          </EmptyState>
        ) : (
          <ul className={CARDS_GRID}>
            {shown.map((card) => (
              <li key={card.id}>
                <CastCardView card={card} cast={cast} onOpen={open} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </ToolPageWrapper>
  );
}
