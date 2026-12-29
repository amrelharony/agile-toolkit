#!/usr/bin/env node
/**
 * Prints tools' ink drawings as finished SVGs, one JSON object of id to SVG,
 * for the scripts that make pictures outside the site (render-book-art.py).
 *
 *   node scripts/ink-svg.mjs retro planning-poker
 *
 * Needs Node 22.18 or later, which reads the drawings' TypeScript as it stands.
 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// The site's modules name each other without an ending, as its bundler allows.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier)) {
      const url = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
    return next(specifier, context);
  },
});

const { drawingToSvg } = await import("../src/lib/ink/svg-string.ts");
const { COMIC_PALETTE } = await import("../src/lib/ink/palette.ts");

const out = {};
for (const id of process.argv.slice(2)) {
  const { default: drawing } = await import(`../src/lib/ink/drawings/tools/${id}.ts`);
  out[id] = drawingToSvg(drawing, COMIC_PALETTE, 96);
}
process.stdout.write(JSON.stringify(out));
