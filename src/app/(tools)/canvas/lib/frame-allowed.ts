import { CSP_HOSTS } from "@/lib/site/csp.mjs";

const FRAMES = new Set(
  CSP_HOSTS.filter((h) => h.directives.includes("frame-src")).map((h) => h.source)
);

/**
 * Whether the site's Content-Security-Policy lets `url` into a frame. One it
 * doesn't is refused by the browser, which leaves a blank box and says why only
 * in its console. A host is let in by adding it, with its reason, to the list
 * the header and the privacy page are built from (lib/site/csp.mjs).
 */
export function frameAllowed(url: string): boolean {
  try {
    return FRAMES.has(new URL(url).origin);
  } catch {
    return false;
  }
}
