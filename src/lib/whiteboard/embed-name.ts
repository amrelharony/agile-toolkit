/**
 * What an embed is called and the address shown for it: one place, so the
 * board, a drawn export, Find, the CSV and a screen reader say the same.
 */
import type { WhiteboardEmbed } from "@/lib/stores/workspace-types";
import { shortText } from "@/lib/utils/cut-text";

const NAMES: Record<WhiteboardEmbed["kind"], string> = {
  youtube: "YouTube video",
  loom: "Loom video",
  figma: "Figma file",
  generic: "Web page",
};

/** The longest link a paste makes an embed of (./paste-text): only one made elsewhere is longer. */
const MOST = 2_048;

/** Its name. One that came without a kind (the validator lets it by) is a web page. */
export const embedName = (kind: WhiteboardEmbed["kind"] | undefined): string =>
  NAMES[kind ?? "generic"] ?? NAMES.generic;

/** Its whole link, as text to search or copy. */
export const embedLink = (src: string | undefined): string => shortText(src ?? "", MOST);

/** Its link as a person reads it: without the https://www. every one starts with. */
export const embedAddress = (src: string | undefined): string =>
  embedLink(src).replace(/^https?:\/\/(www\.)?/i, "") || "No address";
