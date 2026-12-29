/**
 * Card Decks' show-room renderers: frame kind → component, one per kind in
 * `../frames/card-decks.ts`. Kept small and free of tool page code: the
 * `/join` page loads this for every show room.
 *
 *   "cards"  the dealt cards as the host's table shows them: one card large on
 *            a phone, a hand as smaller cards, each with its title and hint. The
 *            text is React text only (the parser already checked it).
 */

import { CARDS_FRAME_KIND, type CardsFrame } from "../frames/card-decks";
import { CardFace, deckArt } from "./card-decks-face";
import { defineShowRenderer, type ShowRendererProps, type ShowRenderers } from "./types";

export function CardsFrameView({ payload, surface }: ShowRendererProps<CardsFrame>) {
  const phone = surface === "phone";
  const one = payload.cards.length === 1;
  const art = deckArt(payload.deck);
  // Two to a row on a phone, unless there's a hint to read under each.
  const hinted = payload.cards.some((card) => card.hint);
  return (
    <div className="space-y-3">
      <p className="text-center text-xs font-medium uppercase tracking-wide text-sub">
        {payload.deck}
        {!one && ` · ${payload.cards.length} cards`}
      </p>
      <ul
        className={
          one ? "space-y-3" : hinted ? "grid gap-3 sm:grid-cols-2" : "grid grid-cols-2 gap-3"
        }
      >
        {payload.cards.map((card, i) => (
          <li
            // Cards in a frame never move, and two may share a text.
            key={i}
            className={
              phone && one
                ? "flex min-w-0 justify-center motion-safe:animate-scale-in"
                : "flex min-w-0"
            }
          >
            <CardFace art={art} large={phone && one}>
              {card.title && (
                <p className="max-w-full break-words text-sm font-semibold text-accent">
                  {card.title}
                </p>
              )}
              <p
                className={
                  phone && one
                    ? "max-w-full break-words font-display text-2xl font-bold text-text sm:text-3xl"
                    : "max-w-full break-words text-base font-semibold text-text"
                }
              >
                {card.text}
              </p>
              {card.hint && <p className="max-w-full break-words text-sm text-sub">{card.hint}</p>}
            </CardFace>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const CARD_DECKS_RENDERERS: ShowRenderers = {
  [CARDS_FRAME_KIND]: defineShowRenderer<CardsFrame>(CardsFrameView),
};
