/**
 * The public address of a stored panel image. The table keeps paths rather than
 * URLs, so moving the art behind a CDN later changes only this function.
 */

const BUCKET = "comic-panels";

/**
 * A story's cover card (cover_path, migration 0043): cut from the share image's
 * crop at card size. Every cover is this one size, so it isn't stored.
 */
export const COVER_WIDTH = 768;
export const COVER_HEIGHT = 403;

export function panelImageUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") ?? "";
  const encoded = path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  return `${base}/storage/v1/object/public/${BUCKET}/${encoded}`;
}

/**
 * How a page's comic art loads, as <img> props. Art below the fold waits until
 * it nears the screen. The one picture a page opens on (`first`) starts with
 * the HTML at high priority instead: it's the page's largest paint, and lazy
 * loading would hold it back until layout.
 */
export function artLoading(first: boolean) {
  return first
    ? ({ loading: "eager", fetchPriority: "high" } as const)
    : ({ loading: "lazy" } as const);
}

/**
 * A weekly strip's panels (four at most) are all the story, so they all load
 * with the page; the first, what it opens on, at high priority.
 */
export function stripArtLoading(index: number) {
  return index === 0 ? artLoading(true) : ({ loading: "eager" } as const);
}
