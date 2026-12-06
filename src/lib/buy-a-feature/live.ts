/**
 * Amr's start_product_game, heard by the Buy-a-Feature page. In the
 * browser the verb writes the new game to the workspace and then tells
 * the page here, so the page can open it, or, while a live room is open
 * on another game, say "Amr started a game. Open it when the room is
 * closed." instead of taking the room away. Over MCP nothing listens: the
 * row arrives by sync and waits in the games list.
 *
 * Plain module, no React and no store: the actions' safety scan allows it.
 */

type Listener = (gameId: string) => void;

let listener: Listener | null = null;

/** The page listens while it is open. Returns the stop. */
export function onProductGameStarted(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

/** Amr's verb started a game in this browser. */
export function productGameStarted(gameId: string): void {
  listener?.(gameId);
}
