/**
 * RLHF Feedback Log — PII redaction of a comparison's text. The page's Log
 * pair (redaction on by default) and the agent's
 * `tool.rlhf_log.record_comparison` (redact defaults to true) both redact,
 * and both warn about, the same fields by this one rule: the prompt, both
 * responses, the reviewer and the reason. The page used to skip the
 * reviewer, and its warning looked at the prompt and responses only; the
 * agent stored everything as given.
 *
 * Redaction is best-effort (lib/utils/redact-pii): emails, common API key
 * shapes, phone and card-like numbers. Names are not caught.
 */

import { looksLikePii, redactPii } from "@/lib/utils/redact-pii";

/** The text fields of a comparison, in the order the page shows them. */
export const RLHF_TEXT_FIELDS = ["prompt", "responseA", "responseB", "reviewer", "reason"] as const;
export type RlhfTextField = (typeof RLHF_TEXT_FIELDS)[number];

export interface RlhfText {
  prompt: string;
  responseA: string;
  responseB: string;
  reviewer?: string;
  reason?: string;
}

/** The fields whose text looks like PII, in page order. */
export function rlhfPiiFields(text: Partial<RlhfText>): RlhfTextField[] {
  return RLHF_TEXT_FIELDS.filter((f) => {
    const v = text[f];
    return typeof v === "string" && v !== "" && looksLikePii(v);
  });
}

/** The comparison's text with PII redacted in every field, and which fields changed. */
export function redactRlhfText(text: RlhfText): { text: RlhfText; redacted: RlhfTextField[] } {
  const out: RlhfText = { ...text };
  const redacted: RlhfTextField[] = [];
  for (const f of RLHF_TEXT_FIELDS) {
    const v = text[f];
    if (v === undefined) continue;
    const r = redactPii(v);
    if (r !== v) {
      out[f] = r;
      redacted.push(f);
    }
  }
  return { text: out, redacted };
}

/** What the agent is told when it keeps PII (redact: false), as the page warns. */
export function piiKeptWarning(fields: RlhfTextField[]): string {
  return `PII detected in this entry (${fields.join(", ")}): stored and exported as-is.`;
}
