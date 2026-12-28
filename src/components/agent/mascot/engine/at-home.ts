/**
 * A walk of his own carries his button off its corner (mascot-sprite.tsx, `place`). What
 * moves the button itself, the visitor's hand or an arrow key, takes over from where he is
 * drawn, so the walk's own distance is put away first: counted twice, he'd leap by it.
 *
 * The mounted sprite does it; with none there's nothing to put away.
 */

let settle: (() => void) | null = null;

/** The sprite's hand in it, while it's mounted. Returns the unmount. */
export function mountAtHome(next: () => void): () => void {
  settle = next;
  return () => {
    if (settle === next) settle = null;
  };
}

/** Whatever walk he was on is over, and his button is where its corner puts it. */
export const putAtHome = (): void => settle?.();
