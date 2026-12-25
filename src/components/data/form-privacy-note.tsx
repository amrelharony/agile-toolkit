import Link from "@/components/motion/transition-link";
import { PRIVACY_PATH, PRIVACY_TITLE } from "@/lib/site/owner";

/**
 * One line under a form that keeps what people type: what is kept and for how
 * long (`note`, from lib/site/disclosures.ts), then a link to the privacy page.
 * The link sits in a sentence, so it keeps the inline touch exception.
 *
 * Without a `note` it is the link's sentence alone, for a card whose own
 * points already say what is kept (the one before a tool's first Ask Amr).
 * `newTab` keeps the page, and what was typed on it, where it is.
 */
export function FormPrivacyNote({ note, newTab }: { note?: string; newTab?: boolean }) {
  const target = newTab ? { target: "_blank", rel: "noopener" } : {};
  return (
    <p data-privacy-note="" className="text-xs text-sub">
      {note && `${note} `}More in{" "}
      <Link href={PRIVACY_PATH} {...target}>
        {PRIVACY_TITLE}
        {newTab && <span className="sr-only"> (opens in a new tab)</span>}
      </Link>
      .
    </p>
  );
}
