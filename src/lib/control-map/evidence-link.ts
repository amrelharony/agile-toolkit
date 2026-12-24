/**
 * An evidence link as the Control Map stores and opens it: https is added to
 * one written without a scheme (`wiki.acme.com/x` would otherwise open a page
 * of this site), and null for anything that isn't an http(s) address.
 * `javascript:`, `data:` and `file:` must never reach the page's links.
 */
export function evidenceLink(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  // Add scheme if missing — also normalize scheme-relative "//host/...".
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)
    ? value
    : `https://${value.replace(/^\/\//, "")}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  return parsed.toString();
}
