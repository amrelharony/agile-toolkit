/**
 * Visitor AI (Amr's AI for signed-out visitors, in the tools' Ask Amr
 * buttons): what the browser and POST /api/ai/tool/visitor share beyond
 * lib/ai/contract.ts. Both sides import from here, so header names and error
 * codes can't drift apart. No server-only or browser-only imports: safe in
 * either bundle.
 *
 * The server owns the model and the quotas (the visitor_ai_config row in
 * Supabase).
 */

/** Is visitor AI switched on in this build? (The server has its own kill switch.) */
export function visitorAiEnabled(): boolean {
  return process.env.NEXT_PUBLIC_VISITOR_AI === "1";
}

/** Response headers on an answer (and on 429s, where they apply). */
export const VISITOR_HEADERS = {
  /** AI uses left today for this visitor. */
  remaining: "x-visitor-ai-remaining",
  /** This visitor's daily limit. */
  limit: "x-visitor-ai-limit",
  /** "1" while Z.AI's peak window is on, else "0". */
  peak: "x-visitor-ai-peak",
  /** AI uses left in this peak window (only while peak = "1"). */
  peakRemaining: "x-visitor-ai-peak-remaining",
  /** This visitor's limit for one peak window. */
  peakLimit: "x-visitor-ai-peak-limit",
  /** When the current peak window ends, ISO 8601 (only while peak = "1"). */
  peakEnds: "x-visitor-ai-peak-ends",
} as const;

/** Error codes, in the JSON body `{ error: code }` of a refusal. */
export type VisitorErrorCode =
  /** 503: visitor AI is switched off (env or the config row). */
  | "disabled"
  /** 403: not from this site. */
  | "forbidden"
  /** 429: too many requests in a burst. */
  | "slow_down"
  /** 413: body too big. */
  | "too_large"
  /** 400: malformed or over a size limit. */
  | "bad_request"
  /** 503: the meter couldn't be reached; the server refuses rather than run unmetered. */
  | "meter_unavailable"
  /** 429: this visitor's daily AI uses are used up. */
  | "visitor_limit"
  /** 429: this visitor's AI uses for the current peak window are used up. */
  | "visitor_peak_limit"
  /** 429: the site's daily AI uses are used up. */
  | "site_limit"
  /** 429: the site's AI uses for the current peak window are used up. */
  | "site_peak_limit"
  /** 429: the model-call caps (per visitor, per day, or per 5 hours) are reached. */
  | "site_busy"
  /** 503: the AI service is busy or down (its 429 / 5xx); try again later. */
  | "upstream_busy"
  /** 502: the AI service answered with an error. */
  | "upstream_error"
  /** 504: the AI service didn't start answering in time. */
  | "timeout";
