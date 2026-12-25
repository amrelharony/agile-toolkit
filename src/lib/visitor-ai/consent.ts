/**
 * A visitor's agreement to Amr's AI, kept in this browser only. One agreement
 * covers every tool's Ask Amr buttons: the card on tool pages
 * (components/ai/ai-consent-compact.tsx) reads and writes it here.
 *
 * The key holds a version, so the card asks again when it covers something
 * new: v2 added the Ask Amr buttons to the AI chat, which has since been
 * removed. A card that covers less than was agreed keeps its version.
 * data/backup.ts leaves the key out of backups, so
 * each browser is asked for itself.
 *
 * No imports: safe in either bundle, and light enough for any page.
 */

/** Where the visitor's agreement is kept (localStorage), and its version. */
export const VISITOR_AI_CONSENT_KEY = "agile-toolkit:amr-ai-consent";
export const VISITOR_AI_CONSENT_VERSION = "v2";

/** Whether this browser already agreed to the current version of the card. */
export function hasVisitorAiConsent(): boolean {
  try {
    return window.localStorage.getItem(VISITOR_AI_CONSENT_KEY) === VISITOR_AI_CONSENT_VERSION;
  } catch {
    return false;
  }
}

/** Remember the agreement (best effort: a blocked storage just asks again next time). */
export function storeVisitorAiConsent(): void {
  try {
    window.localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
  } catch {
    /* storage unavailable: the card shows again next time */
  }
}
