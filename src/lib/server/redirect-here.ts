import { NextResponse } from "next/server";

/**
 * Send the browser on to `path`, a path on this site.
 *
 * For route handlers, which must never build a redirect on request.url or
 * nextUrl: behind a reverse proxy (nginx on the live server) those name the
 * address the server listens on, https://localhost:<port>. The owner's sign-in
 * and the link printed in the book both did, and only a proxy_redirect line in
 * nginx kept them working. A path alone leaves the browser on the site it asked.
 * The middleware may use nextUrl: Next makes its redirects relative by itself.
 */
export function redirectHere(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}
