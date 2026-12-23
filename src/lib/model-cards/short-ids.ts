import type { ModelCard } from "@/lib/stores/workspace-types";

/**
 * Each model card's id as people and the completeness prompt see it: the
 * card shows it, its Remove and its Undo name the card by it, and the prompt
 * heads the card with it. Two cards under one name are a model's revisions
 * (there is no edit), and this is what tells them apart.
 *
 * The last 8 characters: the random part of both the page's ids (UUIDs) and
 * the agent's ("modelCard_" and 8 more). An id whose end another card shares
 * is shown whole, so no two cards show the same ID. Pass every card, not a
 * slice: whether an id is shown whole depends on all of them. The CSV and
 * JSON carry the whole id.
 */
export function modelCardShortIds(cards: readonly Pick<ModelCard, "id">[]): Map<string, string> {
  const ends = new Map<string, number>();
  for (const c of cards) ends.set(c.id.slice(-8), (ends.get(c.id.slice(-8)) ?? 0) + 1);
  return new Map(cards.map((c) => [c.id, ends.get(c.id.slice(-8)) === 1 ? c.id.slice(-8) : c.id]));
}
