/**
 * Lists typed on one line, "pricing, reports", in English or Arabic. An
 * Arabic keyboard types ، and ؛ where a Latin one types , and ; so a box
 * that says "separated by commas" has to take both.
 */

/** `text` with the Arabic comma and semicolon as Latin ones (one for one), ready to split. */
export function latinCommas(text: string): string {
  return text.replace(/\u060C/g, ",").replace(/\u061B/g, ";");
}
