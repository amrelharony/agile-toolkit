import type { Metadata } from "next";
import { FillView } from "./fill-view";

/**
 * /know-each-other/fill#ask=…: where a teammate writes their own user
 * manual, personal map, game facts and own words, from a link the
 * facilitator sent. Its own route, so it never loads the tool's page; the
 * questions are in the link's fragment, which browsers never send to the
 * server. Each link is one team's, so it stays out of search results.
 *
 * The description says only what the page is for: what it keeps and sends
 * is the notice's to say (KNOW_FILL_NOTICE), shown on the page itself.
 */
export const metadata: Metadata = {
  title: "Fill in your own",
  description: "Write how you like to work, then send your reply to the facilitator.",
  robots: { index: false, follow: false },
};

export default function KnowEachOtherFillPage() {
  return <FillView />;
}
