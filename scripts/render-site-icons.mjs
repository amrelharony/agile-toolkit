#!/usr/bin/env node
/** Generate the tab, touch and install icons from the same drawing. Node 22.18+. */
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

import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { createCanvas, loadImage } = createRequire(import.meta.url)("@napi-rs/canvas");
const { nib } = await import("../src/lib/ink/draft.ts");
const { washPath } = await import("../src/lib/ink/wash.ts");
/* The owner's own letters (public/AT.svg), moved onto one 150-unit square. */
const shift = (d, dx, dy) => {
  let x = true;
  return d.replace(/-?\d+(?:\.\d+)?/g, (n) => {
    const v = Number(n) + (x ? dx : dy);
    x = !x;
    return String(Math.round(v * 10) / 10);
  });
};
const T = shift(
  "M21.875 -72.34L-4.31 -67.73L-3.875 -83.73L67.47 -96.28L67.03 -80.3L40.94 -75.7L39.3 -6.92L20.36 -3.58Z",
  48.6,
  111.3
);
const A = shift(
  "M13.31 -93.66L32.36 -96.875L42.53 -7.19L28.83 -4.86L27.09 -22.86L16.55 -21.08L14.86 -2.5L0.625 -0.11Z",
  38.54,
  135.6
);
const HOLE = shift("M25.98 -36.375L23.22 -65.94L22.4 -78L17.98 -35.03Z", 38.54, 135.6);
const WASH = washPath({ cx: 76, cy: 76, rx: 60, ry: 55, seed: 12 }, 0.12);

// The maskable tile keeps the letters inside the central 80% safe circle.
// Raster launchers use a light tile. The tab follows the system theme.
function mark(size, kind = "tab") {
  const mask = kind === "maskable";
  const fine = kind === "tab";
  const border = fine ? 5 : 1.8;
  const radius = mask || kind === "apple" ? 0 : 30;
  const line = mask ? 0 : border;
  const ink = "#102f35";
  const paper = "#faf9f5";
  const yellow = "#ffc845";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 150 150">
${fine ? `<style>@media (prefers-color-scheme:dark){.tile{fill:#102329;stroke:#f4f1e8}.wash{fill:#2f6f66}.ink{fill:#f4f1e8}.tee{stroke:#f4f1e8}.gold{fill:#ffd25a}.hole{fill:#2a625c}}</style>` : ""}
<rect class="tile" x="${line / 2}" y="${line / 2}" width="${150 - line}" height="${150 - line}" rx="${radius}" fill="${paper}" stroke="${ink}" stroke-width="${line}"/>
<path class="wash" d="${WASH}" fill="#9fdccf" opacity=".75"/>
<g transform="translate(75 75) scale(${mask ? 0.78 : fine ? 0.94 : 0.98}) translate(-75 -75)">
${fine ? "" : `<path d="${shift(T, 3, 3)}${shift(A, 3, 3)}" fill="${ink}" opacity=".16"/>`}
<path class="ink tee" d="${T}" fill="${ink}" stroke="${ink}" stroke-width="${fine ? 3 : 1.5}" stroke-linejoin="round"/>
<path class="gold" d="${A}" fill="${yellow}"/>
<path class="hole" d="${HOLE}" fill="#b6e4da"/>
<path class="ink" d="${nib(A, fine ? 6 : 4.4, 3)}${nib(HOLE, fine ? 4 : 3, 5)}" fill="${ink}"/>
</g>
</svg>
`;
}

writeFileSync(new URL("../src/app/icon.svg", import.meta.url), mark(150));
for (const [file, size, kind] of [
  ["apple-touch-icon", 180, "apple"],
  ["icon-192", 192, "install"],
  ["icon-512", 512, "install"],
  ["icon-maskable-512", 512, "maskable"],
]) {
  const canvas = createCanvas(size, size);
  const image = await loadImage(Buffer.from(mark(size, kind)));
  canvas.getContext("2d").drawImage(image, 0, 0, size, size);
  writeFileSync(new URL(`../public/${file}.png`, import.meta.url), canvas.toBuffer("image/png"));
}
