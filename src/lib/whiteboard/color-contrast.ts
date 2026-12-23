/**
 * WCAG contrast between two colours, for the property bar's text colours:
 * a sticky's "A" offers only the inks that read on every selected note.
 * Hex colours only (#rgb, #rgba, #rrggbb, #rrggbbaa; alpha ignored); a
 * colour in another form can't be measured, so it doesn't count either way.
 */

/** Body text's minimum contrast (WCAG 1.4.3, AA). */
export const MIN_TEXT_CONTRAST = 4.5;

/** A hex colour's red, green and blue (0-255), or null for any other form. */
export function parseHexColor(color: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3,8})$/i.exec(color.trim());
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .slice(0, 3)
      .split("")
      .map((c) => c + c)
      .join("");
  } else if (hex.length === 6 || hex.length === 8) {
    hex = hex.slice(0, 6);
  } else {
    return null;
  }
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance of an sRGB colour, 0 (black) to 1 (white). */
export function relativeLuminance([r, g, b]: readonly [number, number, number]): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Contrast ratio of two colours (1 to 21), or null when either can't be read. */
export function contrastRatio(a: string, b: string): number | null {
  const ca = parseHexColor(a);
  const cb = parseHexColor(b);
  if (!ca || !cb) return null;
  const la = relativeLuminance(ca);
  const lb = relativeLuminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Whether `ink` reaches `min` contrast on every one of `fills` that can be
 * measured (a fill in a form other than hex is skipped).
 */
export function readableOnAll(
  ink: string,
  fills: readonly string[],
  min: number = MIN_TEXT_CONTRAST
): boolean {
  return fills.every((fill) => {
    const ratio = contrastRatio(ink, fill);
    return ratio === null || ratio >= min;
  });
}
