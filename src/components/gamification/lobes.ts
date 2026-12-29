import { r1 } from "@/lib/ink/rng";

/**
 * An edge of `n` lobes round a middle: the pleats of a rosette, the rim of a
 * medal, the wax of a seal. `dip` is how deep the lobes are cut; `ry` flattens it.
 */
export function lobes(
  cx: number,
  cy: number,
  r: number,
  n: number,
  dip: number,
  { ry = r, pointed = false }: { ry?: number; pointed?: boolean } = {}
): string {
  const at = (i: number, out: number) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    return `${r1(cx + Math.cos(a) * (r + out))} ${r1(cy + Math.sin(a) * (ry + out))}`;
  };
  let d = `M${at(0, -dip)}`;
  for (let i = 0; i < n; i++) {
    // Every third lobe is cut a hair longer, so the edge looks drawn.
    const uneven = (i % 3) * 0.2;
    d += pointed
      ? `L${at(i + 0.5, uneven)}L${at(i + 1, -dip)}`
      : `Q${at(i + 0.5, dip * 0.9 + uneven)} ${at(i + 1, -dip)}`;
  }
  return `${d}Z`;
}
