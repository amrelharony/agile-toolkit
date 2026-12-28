/**
 * The 86 success criteria of WCAG 2.2 (W3C Recommendation, 5 October 2023):
 * number, level and name. https://www.w3.org/TR/WCAG22/
 *
 * The level matters more than it looks: a page conforms at AA only when it
 * meets every A and AA criterion, so one open issue at A or AA is enough to
 * miss it, however minor its severity.
 */

export type WcagLevel = "A" | "AA" | "AAA";

export interface WcagCriterion {
  id: string;
  level: WcagLevel;
  name: string;
}

const ROWS: readonly (readonly [id: string, level: WcagLevel, name: string])[] = [
  ["1.1.1", "A", "Non-text Content"],
  ["1.2.1", "A", "Audio-only and Video-only (Prerecorded)"],
  ["1.2.2", "A", "Captions (Prerecorded)"],
  ["1.2.3", "A", "Audio Description or Media Alternative (Prerecorded)"],
  ["1.2.4", "AA", "Captions (Live)"],
  ["1.2.5", "AA", "Audio Description (Prerecorded)"],
  ["1.2.6", "AAA", "Sign Language (Prerecorded)"],
  ["1.2.7", "AAA", "Extended Audio Description (Prerecorded)"],
  ["1.2.8", "AAA", "Media Alternative (Prerecorded)"],
  ["1.2.9", "AAA", "Audio-only (Live)"],
  ["1.3.1", "A", "Info and Relationships"],
  ["1.3.2", "A", "Meaningful Sequence"],
  ["1.3.3", "A", "Sensory Characteristics"],
  ["1.3.4", "AA", "Orientation"],
  ["1.3.5", "AA", "Identify Input Purpose"],
  ["1.3.6", "AAA", "Identify Purpose"],
  ["1.4.1", "A", "Use of Color"],
  ["1.4.2", "A", "Audio Control"],
  ["1.4.3", "AA", "Contrast (Minimum)"],
  ["1.4.4", "AA", "Resize Text"],
  ["1.4.5", "AA", "Images of Text"],
  ["1.4.6", "AAA", "Contrast (Enhanced)"],
  ["1.4.7", "AAA", "Low or No Background Audio"],
  ["1.4.8", "AAA", "Visual Presentation"],
  ["1.4.9", "AAA", "Images of Text (No Exception)"],
  ["1.4.10", "AA", "Reflow"],
  ["1.4.11", "AA", "Non-text Contrast"],
  ["1.4.12", "AA", "Text Spacing"],
  ["1.4.13", "AA", "Content on Hover or Focus"],
  ["2.1.1", "A", "Keyboard"],
  ["2.1.2", "A", "No Keyboard Trap"],
  ["2.1.3", "AAA", "Keyboard (No Exception)"],
  ["2.1.4", "A", "Character Key Shortcuts"],
  ["2.2.1", "A", "Timing Adjustable"],
  ["2.2.2", "A", "Pause, Stop, Hide"],
  ["2.2.3", "AAA", "No Timing"],
  ["2.2.4", "AAA", "Interruptions"],
  ["2.2.5", "AAA", "Re-authenticating"],
  ["2.2.6", "AAA", "Timeouts"],
  ["2.3.1", "A", "Three Flashes or Below Threshold"],
  ["2.3.2", "AAA", "Three Flashes"],
  ["2.3.3", "AAA", "Animation from Interactions"],
  ["2.4.1", "A", "Bypass Blocks"],
  ["2.4.2", "A", "Page Titled"],
  ["2.4.3", "A", "Focus Order"],
  ["2.4.4", "A", "Link Purpose (In Context)"],
  ["2.4.5", "AA", "Multiple Ways"],
  ["2.4.6", "AA", "Headings and Labels"],
  ["2.4.7", "AA", "Focus Visible"],
  ["2.4.8", "AAA", "Location"],
  ["2.4.9", "AAA", "Link Purpose (Link Only)"],
  ["2.4.10", "AAA", "Section Headings"],
  ["2.4.11", "AA", "Focus Not Obscured (Minimum)"],
  ["2.4.12", "AAA", "Focus Not Obscured (Enhanced)"],
  ["2.4.13", "AAA", "Focus Appearance"],
  ["2.5.1", "A", "Pointer Gestures"],
  ["2.5.2", "A", "Pointer Cancellation"],
  ["2.5.3", "A", "Label in Name"],
  ["2.5.4", "A", "Motion Actuation"],
  ["2.5.5", "AAA", "Target Size (Enhanced)"],
  ["2.5.6", "AAA", "Concurrent Input Mechanisms"],
  ["2.5.7", "AA", "Dragging Movements"],
  ["2.5.8", "AA", "Target Size (Minimum)"],
  ["3.1.1", "A", "Language of Page"],
  ["3.1.2", "AA", "Language of Parts"],
  ["3.1.3", "AAA", "Unusual Words"],
  ["3.1.4", "AAA", "Abbreviations"],
  ["3.1.5", "AAA", "Reading Level"],
  ["3.1.6", "AAA", "Pronunciation"],
  ["3.2.1", "A", "On Focus"],
  ["3.2.2", "A", "On Input"],
  ["3.2.3", "AA", "Consistent Navigation"],
  ["3.2.4", "AA", "Consistent Identification"],
  ["3.2.5", "AAA", "Change on Request"],
  ["3.2.6", "A", "Consistent Help"],
  ["3.3.1", "A", "Error Identification"],
  ["3.3.2", "A", "Labels or Instructions"],
  ["3.3.3", "AA", "Error Suggestion"],
  ["3.3.4", "AA", "Error Prevention (Legal, Financial, Data)"],
  ["3.3.5", "AAA", "Help"],
  ["3.3.6", "AAA", "Error Prevention (All)"],
  ["3.3.7", "A", "Redundant Entry"],
  ["3.3.8", "AA", "Accessible Authentication (Minimum)"],
  ["3.3.9", "AAA", "Accessible Authentication (Enhanced)"],
  ["4.1.2", "A", "Name, Role, Value"],
  ["4.1.3", "AA", "Status Messages"],
];

export const WCAG_CRITERIA: readonly WcagCriterion[] = ROWS.map(([id, level, name]) => ({
  id,
  level,
  name,
}));

const BY_ID = new Map(WCAG_CRITERIA.map((c) => [c.id, c]));

/** A name's words alone: "SC Contrast (Minimum), Level AA" and "contrast minimum" are one key. */
const nameKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/\blevel a{1,3}\b|\bsc\b|\bwcag\b(?: ?2\.[0-2]\b)?/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const BY_NAME = new Map(WCAG_CRITERIA.map((c) => [nameKey(c.name), c]));

/**
 * The criterion a text names: "1.4.3", "SC 1.4.3 Contrast", a scanner's tag
 * such as axe-core's "wcag143", or its official name. Null when it names
 * none of the 86.
 */
export function findCriterion(text: string): WcagCriterion | null {
  const m =
    /(?<![\d.])(\d)\.(\d)\.(\d{1,2})(?![\d.]*\d)/.exec(text) ??
    /\bwcag(\d)(\d)(\d{1,2})\b/i.exec(text);
  return m ? (BY_ID.get(`${m[1]}.${m[2]}.${m[3]}`) ?? null) : (BY_NAME.get(nameKey(text)) ?? null);
}

const isParsing = (text: string): boolean => /(?<![\d.])4\.1\.1(?![\d.])|\bwcag411\b/i.test(text);
const isBestPractice = (text: string): boolean => /\bbest[\s-]?practices?\b/i.test(text);

/**
 * Whether an issue can't miss a level: its text names a criterion WCAG 2.2
 * removed, or says it is a best practice. Any other text that names no
 * criterion hides a level nobody has looked up yet.
 */
export const countsForNoLevel = (text: string): boolean =>
  findCriterion(text) === null && (isParsing(text) || isBestPractice(text));

/** What to keep for a typed criterion: its number when it is one, else the text as typed. */
export const criterionText = (text: string): string => findCriterion(text)?.id ?? text.trim();

/** "Contrast (Minimum), Level AA", or why it has no level. "" while nothing is typed. */
export function criterionHint(text: string): string {
  if (!text.trim()) return "";
  const c = findCriterion(text);
  if (c) return `${c.name}, Level ${c.level}`;
  if (isParsing(text))
    return "4.1.1 Parsing was removed in WCAG 2.2, so it counts toward no level.";
  if (isBestPractice(text)) return "A best practice, so it counts toward no level.";
  return "Not a WCAG 2.2 criterion, so its level isn't known. Pick one from the list, or type best practice if none applies.";
}
