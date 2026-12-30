import { execFileSync } from "node:child_process";

import { contentSecurityPolicy } from "./src/lib/site/csp.mjs";

/** @type {import('next').NextConfig} */

/**
 * Security headers applied to every route.
 *
 * The Content-Security-Policy is built from src/lib/site/csp.mjs, which holds
 * every directive and every outside host with the reason it is allowed. The
 * privacy page (/privacy) lists the hosts from that same file, so add or
 * remove a host there, never here.
 */
// BUG-A9: 'unsafe-eval' is for `next dev` only. Production hydration needs no
// eval(); the React Refresh runtime (HMR) does, and without it every client
// component fails to hydrate silently (see DIRECTIVES in csp.mjs).
const isDev = process.env.NODE_ENV !== "production";

const cspDirectives = contentSecurityPolicy({ dev: isDev });

const securityHeaders = [
  { key: "Content-Security-Policy", value: cspDirectives },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // microphone=(self): the canvas's voice typing (Web Speech API)
  // needs the mic for our OWN origin. An empty allowlist `microphone=()` forbids
  // it everywhere — including us — so clicking Dictate fails with no permission
  // prompt at all. camera + geolocation stay fully disabled (unused).
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  // HSTS: 2 years, include subdomains, preload-eligible. Vercel terminates
  // TLS so HTTPS is the only entry point in production.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Cross-origin isolation: same-origin for opener (prevents window.opener
  // hijack from popups) and same-origin for embedder (blocks third-party
  // documents from embedding our pages in a way they can read).
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

/**
 * The commit this build is made from, for /api/health. Named by whoever builds
 * it (BUILD_COMMIT, or Vercel), else read from git; empty when neither knows,
 * such as a copy of the files without their .git.
 */
function buildCommit() {
  const named = process.env.BUILD_COMMIT || process.env.VERCEL_GIT_COMMIT_SHA;
  if (named) return named;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const nextConfig = {
  // Written into the code at build time, so the live server names its build,
  // not whatever its folder holds by then.
  env: { BUILD_COMMIT: buildCommit() },
  // next build type-checks the app only: tsconfig.build.json leaves out the
  // tests and scripts, which CI's own `tsc --noEmit` still checks. With them,
  // the build's type check needed about 4.9 GB of heap; without, about 3.6 GB.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  // Vercel builds without webpack's persistent cache. Vercel restores
  // .next/cache from the last deploy, and webpack keeps cache entries for 60
  // days, so by 2026-12-09 the restored cache was 5.1 GB. Loading it took the
  // webpack worker past 7 GB, over the 8 GB, no-swap Standard build machine,
  // and every production build was killed for running out of memory. Measured
  // on preview builds of the same commit: with the cache off the build peaked
  // at 5.9 GB and took 5 minutes, about as long as with the cache. A local
  // `npm run build` and CI keep the cache (CI starts without one anyway); a
  // local `vercel build` sets VERCEL=1 too, so it builds the way Vercel does.
  // scripts/next-build.mjs deletes the stale cache, so Vercel stops uploading it.
  webpack(config, { dev }) {
    if (!dev && process.env.VERCEL === "1") config.cache = false;
    return config;
  },
  experimental: {
    // Next 14 compiles in separate worker processes, which free their memory
    // between the server, edge and client builds, only when there is no custom
    // webpack config unless this says so. The webpack() above would turn it off.
    webpackBuildWorker: true,
  },
  async redirects() {
    return [
      // The old comic reader. Its pages were a PDF's, so they map to nothing
      // more specific than the comics section.
      { source: "/agile-at-work", destination: "/comics", permanent: true },
      { source: "/agile-at-work/:path*", destination: "/comics", permanent: true },
      // Who runs the site and how to reach him are on the privacy page. Not
      // permanent: a browser keeps a permanent redirect for good, and either
      // address may get a page of its own one day.
      { source: "/about", destination: "/privacy", permanent: false },
      { source: "/contact", destination: "/privacy", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      // Amr's sprite sheet: committed under a content-hashed name
      // (components/agent/mascot/mascot-asset.ts), so a changed sheet always
      // gets a new URL and the current one can be cached forever.
      {
        source: "/mascot/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // The cast puppets' atlases: content-hashed names too
      // (aaw-NN[@2x].<sha8>.webp, written by scripts/build-cast-rigs.py), so a
      // rebuilt atlas always gets a new URL.
      {
        source: "/cast/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // The book's cover and the share images (lib/book/art.ts): content-hashed
      // names too. Their own folder, never /book/:path*, which would also match
      // the /book page.
      {
        source: "/media/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // A link preview can be drawn inside another site's page, which the
      // site-wide same-origin CORP would block. Only the share images: the
      // cover itself stays same-origin, like the rest of the site.
      {
        source: "/media/share-:file",
        headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
      },
      // Also download when opened directly. Don't let the offline page cache
      // save a second copy of either book file (about 50 MB each).
      {
        source: "/agile-at-work-volume-2.:format(pdf|epub)",
        headers: [
          { key: "Content-Disposition", value: "attachment" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      // Service worker: always revalidate so a new deploy's worker is picked
      // up on the next visit instead of whenever the HTTP cache expires.
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
