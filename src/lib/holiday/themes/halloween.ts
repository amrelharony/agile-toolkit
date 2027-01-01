import type { HolidayOverlayContext, HolidayTheme } from "../types";
import {
  accentTokens,
  baseParticleConfig,
  clickBurst,
  combineInteractivity,
  hoverRepel,
  makeOverlay,
} from "./_shared";

const PRIMARY = "#f97316";
const SECONDARY = "#a855f7";
const GLOW = "rgba(249, 115, 22, 0.3)";

/** Three bats cross the greeting with staggered starts and flapping wings. */
function batSwarmAnimate(svg: SVGSVGElement, ctx: HolidayOverlayContext): () => void {
  const bats = svg.querySelectorAll<SVGGElement>("[data-hw-bat]");
  const moon = svg.querySelector<SVGGElement>("[data-hw-moon]");
  // Tween, Timeline and from() all share an Animation base class with .kill().
  // Use Animation as the common type instead of casting Timelines to Tween.
  const tweens: gsap.core.Animation[] = [];

  // Keep the full path inside the sky, including the shallowest dip.
  bats.forEach((bat, i) => {
    const yStart = 34 + i * 27;
    const yMid = yStart - 10 + (i % 2 === 0 ? -6 : 6);
    const wingsTl = ctx.gsap.timeline({ repeat: -1, defaults: { ease: "sine.inOut" } });
    const wings = bat.querySelectorAll<SVGPathElement>("[data-hw-wing]");
    wingsTl
      .to(wings, { scaleY: 0.5, duration: 0.18, transformOrigin: "50% 50%" })
      .to(wings, { scaleY: 1.0, duration: 0.18 });
    tweens.push(wingsTl);

    const flight = ctx.gsap.fromTo(
      bat,
      { x: -24, y: yStart },
      {
        keyframes: [
          { x: 66, y: yMid },
          { x: 134, y: yStart + 4 },
          { x: 228, y: yMid - 4 },
          { x: 344, y: yStart },
        ],
        duration: 6 + i,
        repeat: -1,
        ease: "none",
        delay: i * 1.2,
      }
    );
    tweens.push(flight);
  });

  if (moon) {
    // Once it has risen: started with it, the pulse read the entrance's 0 as
    // the end to come back to, and the moon went out every few seconds.
    ctx.gsap.fromTo(
      moon,
      { opacity: 1 },
      {
        opacity: 0.9,
        duration: 2.4,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
        delay: 1.2,
        immediateRender: false,
      }
    );
    tweens.push(
      ctx.gsap.from(moon, {
        opacity: 0,
        scale: 0.6,
        svgOrigin: "264 52",
        duration: 1.2,
        ease: "back.out(1.4)",
      })
    );
  }

  return () => {
    tweens.forEach((t) => {
      try {
        t.kill();
      } catch {
        /* ignore */
      }
    });
    bats.forEach((b) => ctx.gsap.killTweensOf(b));
    if (moon) ctx.gsap.killTweensOf(moon);
  };
}

/** A single bat as an SVG group with two wing paths so they can flap. */
function bat(id: number): string {
  return `<g data-hw-bat data-hw-bat-${id} transform="translate(${id * 62} ${id === 2 ? 36 : 76})">
    <g fill="#d8b4fe">
      <path data-hw-wing d="M 0 0 Q -8 -8 -16 -4 Q -14 2 -8 4 Q -4 4 0 2 Z"/>
      <path data-hw-wing d="M 0 0 Q 8 -8 16 -4 Q 14 2 8 4 Q 4 4 0 2 Z"/>
      <circle cx="0" cy="2" r="3"/>
      <path d="M -2 -2 L -1 -4 L 0 -2 L 1 -4 L 2 -2 Z"/>
    </g>
  </g>`;
}

/** Start with a visible scene even when animations are disabled. */
const halloweenSky = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 120" width="100%" height="100%" data-holiday-svg="halloween-sky">
  ${bat(1)}${bat(2)}${bat(3)}
  <g data-hw-moon transform="translate(264 52)">
    <defs>
      <radialGradient id="hw-moon-glow" cx="50%" cy="50%" r="60%">
        <stop offset="0%" stop-color="rgba(168, 85, 247, 0.35)"/>
        <stop offset="100%" stop-color="transparent"/>
      </radialGradient>
    </defs>
    <circle cx="0" cy="0" r="50" fill="url(#hw-moon-glow)"/>
    <circle cx="0" cy="0" r="28" fill="#fde68a" opacity="0.85"/>
    <circle cx="-6" cy="-4" r="3" fill="#a855f7" opacity="0.35"/>
    <circle cx="6" cy="6" r="2" fill="#a855f7" opacity="0.3"/>
  </g>
</svg>`;

const theme: HolidayTheme = {
  id: "halloween",
  name: "Halloween",
  accent: { primary: PRIMARY, secondary: SECONDARY, glow: GLOW },
  cssTokens: accentTokens(PRIMARY, SECONDARY, GLOW),
  particleConfig: baseParticleConfig({
    particles: {
      number: { value: 14, density: { enable: true } },
      color: { value: ["#f97316", "#a855f7", "#fbbf24"] },
      opacity: { value: { min: 0.4, max: 0.85 } },
      size: { value: { min: 10, max: 16 } },
      move: {
        enable: true,
        speed: { min: 0.4, max: 1.2 },
        direction: "none",
        outModes: { default: "out" },
      },
      // Circles only — bat/pumpkin/ghost emoji glyphs render flat on Windows
      // sans-serif. The flying-bat SVG overlay carries the spooky theming.
      shape: { type: "circle" },
      rotate: { value: { min: -30, max: 30 }, animation: { enable: true, speed: 3, sync: false } },
    },
    interactivity: combineInteractivity(
      // Click = ghost puff (8 particles)
      clickBurst({ quantity: 10 }),
      // Hover = particles flee (spooky)
      hoverRepel({ distance: 160, duration: 0.5 })
    ),
  }),
  overlay: makeOverlay(halloweenSky, batSwarmAnimate, "center"),
  accessibility: { reducedMotionFallback: "accent-only" },
};
export default theme;
