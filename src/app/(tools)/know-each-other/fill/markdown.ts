/**
 * The writer's own copy of their reply from the fill-in page ("Download my
 * answers"): their user manual, personal map, game facts and own words, as
 * Markdown. Facts are in it, since it is their own copy. Lines are
 * collapsed and pipes escaped, as the page's export does.
 */

import {
  JOHARI_CREDIT,
  KNOW_PART_HEADINGS,
  PERSONAL_MAPS_CREDIT,
} from "@/lib/know-each-other/credit";
import type { KnowReply } from "@/lib/know-each-other/pack";
import { wordLabel, wordSet } from "@/lib/know-each-other/words";
import { creditLine, creditUrl, type SectionCredit } from "@/lib/sectioned/model";

const oneLine = (s: string) =>
  s
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();

/** "30 Nov 2026" from "2026-11-30"; anything else as it is. */
function dayText(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const credit = (c: SectionCredit) => {
  const url = creditUrl(c);
  return url ? `${creditLine(c)} · ${url}` : creditLine(c);
};

/** What the file holds, at its foot. */
export const FILL_MARKDOWN_FOOTER =
  "Your own copy of your answers for Know Each Other. The game facts are in it, so keep it to yourself.";

/** A reply as its writer's own Markdown copy. `today` is YYYY-MM-DD ("" for no date line). */
export function fillReplyMarkdown(reply: Omit<KnowReply, "id">, today: string): string {
  const blocks: string[] = [`# ${oneLine(reply.name)}`];
  if (today) blocks.push(dayText(today));
  if (reply.manual?.length) {
    blocks.push(
      `## ${KNOW_PART_HEADINGS.manual}`,
      reply.manual.map((a) => `- **${oneLine(a.label)}:** ${oneLine(a.text)}`).join("\n")
    );
  }
  if (reply.map?.length) {
    blocks.push(
      `## ${KNOW_PART_HEADINGS.map}`,
      reply.map
        .map((b) =>
          [`- ${oneLine(b.label)}`, ...b.items.map((i) => `  - ${oneLine(i)}`)].join("\n")
        )
        .join("\n")
    );
  }
  if (reply.facts?.length) {
    blocks.push(
      `## ${KNOW_PART_HEADINGS.facts}`,
      reply.facts.map((f) => `- ${oneLine(f)}`).join("\n")
    );
  }
  if (reply.words?.picks.length) {
    const { setId, picks } = reply.words;
    const labels = picks.map((w) => wordLabel(setId, w)).filter((w): w is string => Boolean(w));
    blocks.push(
      `## ${KNOW_PART_HEADINGS.words} (${wordSet(setId).name})`,
      `- Your own words: ${labels.join(", ")}`
    );
  }
  const credits = [
    ...(reply.map?.length ? [credit(PERSONAL_MAPS_CREDIT)] : []),
    ...(reply.words?.picks.length ? [credit(JOHARI_CREDIT)] : []),
  ];
  blocks.push("---", ...credits, FILL_MARKDOWN_FOOTER);
  return `${blocks.join("\n\n")}\n`;
}
