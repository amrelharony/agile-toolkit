/**
 * A CSS length in px, as the browser would work it out: jsdom has no layout,
 * and hands back what a style says.
 */
export interface LengthsAt {
  /** The screen, px. */
  vw?: number;
  vh?: number;
  /** What 100% is, px (for a fixed box's edges, the screen). */
  percent?: number;
  /** The root's font size, px (the usual 16). */
  rem?: number;
  /** The safe areas: env()'s value by its name, px (0). */
  env?: Record<string, number>;
  /** Custom properties by name. One that isn't here takes its fallback. */
  vars?: Record<string, string>;
}

export function cssPx(expr: string, at: LengthsAt = {}): number {
  const { vw = 0, vh = 0, percent = 0, rem = 16, env = {}, vars = {} } = at;
  let js = expr.replace(/env\(\s*([\w-]+)[^)]*\)/g, (_, name: string) => `${env[name] ?? 0}px`);
  // From the inside out: a fallback, or a property, can hold another var(). The
  // last one holds none, but can hold a calc() or a max().
  for (let from = js.lastIndexOf("var("); from >= 0; from = js.lastIndexOf("var(")) {
    let end = from + "var(".length;
    for (let depth = 1; depth > 0 && end < js.length; end++)
      depth += js[end] === "(" ? 1 : js[end] === ")" ? -1 : 0;
    const [, name, fallback] = /^\s*(--[\w-]+)\s*(?:,([^]*))?$/.exec(js.slice(from + 4, end - 1))!;
    const value = vars[name] ?? fallback;
    if (value === undefined) throw new Error(`no ${name}, and no fallback: ${expr}`);
    js = `${js.slice(0, from)}${cssPx(value, at)}px${js.slice(end)}`;
  }
  const units: Record<string, number> = {
    px: 1,
    rem,
    vw: vw / 100,
    vh: vh / 100,
    dvh: vh / 100,
    "%": percent / 100,
  };
  js = js
    .replace(/(\d*\.?\d+)(px|rem|dvh|vh|vw|%)/g, (_, n: string, unit: string) =>
      String(Number(n) * units[unit])
    )
    .replace(/\bcalc\(/g, "(")
    .replace(/\b(min|max)\(/g, "Math.$1(");
  if (!/^[\d\s.e+\-*/(),]*$/.test(js.replace(/Math\.m(in|ax)\(/g, "(")))
    throw new Error(`can't evaluate: ${expr}`);
  return Number(new Function(`return ${js};`)());
}
