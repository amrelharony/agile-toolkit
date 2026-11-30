/**
 * Whether a line someone typed may be about their safety or someone else's:
 * harassment, bullying, abuse, discrimination, assault, threats, self-harm,
 * suicide, or not being safe. A short English keyword check, best effort
 * and never a diagnosis: Coaching Studio's talk and practice show the
 * support line on a hit (our words, never the model's), send nothing to
 * the AI for that press, and keep the rest of that talk on the guide.
 *
 * Pure and server-safe: the page runs it before a send, and the talk and
 * practice fallbacks run it on the server too. No imports.
 */

/** The words and phrases that pause the AI, lower case; a space matches any run of spaces. */
export const SUPPORT_TERMS: readonly string[] = [
  "harass",
  "harassed",
  "harasses",
  "harassing",
  "harassment",
  "bully",
  "bullied",
  "bullies",
  "bullying",
  "abuse",
  "abused",
  "abuses",
  "abusing",
  "abusive",
  "discriminate",
  "discriminated",
  "discriminates",
  "discriminating",
  "discrimination",
  "discriminatory",
  "assault",
  "assaulted",
  "assaulting",
  "threats",
  "threaten",
  "threatened",
  "threatening",
  "threatens",
  "self-harm",
  "self harm",
  "selfharm",
  "harm myself",
  "hurt myself",
  "hurting myself",
  "suicide",
  "suicidal",
  "kill myself",
  "end my life",
  "not safe",
  "feel unsafe",
  "feels unsafe",
  "felt unsafe",
  "feeling unsafe",
  "in danger",
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Built with `new RegExp`: the type check targets ES5, which refuses the
// `u` flag on a literal. Whole words only, on letter and digit edges.
const SUPPORT_RE = new RegExp(
  `(?<![\\p{L}\\p{N}_])(?:${[...SUPPORT_TERMS]
    .sort((a, b) => b.length - a.length)
    .map((t) => t.split(/\s+/).map(escape).join("\\s+"))
    .join("|")})(?![\\p{L}\\p{N}_])`,
  "iu"
);

/** Whether `text` holds a word or phrase that may need support beyond a work talk. */
export function mayNeedSupport(text: string): boolean {
  return typeof text === "string" && text.trim() !== "" && SUPPORT_RE.test(text);
}

/** Whether any of `texts` may need support. */
export const anyNeedSupport = (texts: readonly (string | undefined)[]): boolean =>
  texts.some((t) => typeof t === "string" && mayNeedSupport(t));
