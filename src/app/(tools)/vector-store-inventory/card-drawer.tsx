/** Cards standing on edge, every sixth with its tab up. More than the box holds: it shows as many as it is full. */
const CARDS = Array.from({ length: 48 }, (_, i) =>
  i % 6 === 0 ? `M${i * 4 + 2} 1V16` : `M${i * 4 + 2} 4.5V16`
).join("");

/** How full a collection's box is, next to the fullest one: 0 to 1. */
export function drawerFill(docs: number, most: number): number {
  return docs > 0 && most > 0 ? Math.min(1, docs / most) : 0;
}

/**
 * A collection's documents as index cards standing in a box, all boxes on one scale:
 * the largest collection fills its own. Any document at all shows one card.
 * Decorative: the count stands over it.
 */
export function CardDrawer({ docs, most }: { docs: number; most: number }) {
  const fill = drawerFill(docs, most);
  return (
    <span className="relative ml-auto mt-0.5 block h-4 w-24 px-1" aria-hidden="true">
      <span
        className="block h-full overflow-hidden text-accent"
        style={{ width: `${fill * 100}%`, minWidth: fill > 0 ? "4px" : undefined }}
        data-drawer={fill}
      >
        <svg
          width={192}
          height={16}
          className="block max-w-none"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
          focusable="false"
        >
          <path d={CARDS} />
        </svg>
      </span>
      {/* The box is low, so the cards stand out of it. */}
      <span className="absolute inset-x-0 bottom-0 h-2 rounded-b-sm border-[1.5px] border-t-0 border-text" />
    </span>
  );
}
