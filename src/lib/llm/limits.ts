/**
 * The output-token limit of one AI run: where the setting starts and how far
 * it goes. No imports, so the key store can read it without the price table.
 *
 * The current models think before they answer, and all four vendors count that
 * thinking toward the limit. At the old 1,024 a run could spend it all on
 * thinking and leave no answer. The limit is only a cap: a short answer costs
 * the same under a high one.
 */

export const MIN_OUTPUT_TOKENS = 64;

/**
 * OpenAI suggests room for 25,000 tokens to start with. 16,000 is the most
 * that also suits older models people still type under Custom: gpt-4o, and
 * the models tuned from it, refuse a limit over 16,384.
 */
export const DEFAULT_OUTPUT_TOKENS = 16_000;

/** What everyone had before. Most people who have it saved never chose it. */
export const OLD_DEFAULT_OUTPUT_TOKENS = 1_024;

/** Claude Haiku 4.5 and Opus 4.5 take no more than this; the current models take 128,000. */
export const MAX_OUTPUT_TOKENS = 64_000;

/**
 * True for an error text in which a vendor refuses our output limit. Each names
 * the field: max_tokens, max_completion_tokens or maxOutputTokens. "Unsupported"
 * is about the field itself, not about how high it is.
 */
export function refusesLimit(errorText: string): boolean {
  return (
    /max_?(?:completion_?|output_?)?tokens/i.test(errorText) && !/unsupported/i.test(errorText)
  );
}

/**
 * Added to the limit of a call that wants only a line or two of JSON back, so
 * a model that thinks first still has room to write it.
 */
export const THINKING_ROOM_TOKENS = 4_000;
