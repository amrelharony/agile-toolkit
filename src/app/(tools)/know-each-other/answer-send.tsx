"use client";

/**
 * "Send to…" on a user manual answer: propose it as a Working Agreement
 * rule, under Kickoff's name for that route, with no name in it (the
 * rule's description is "From a user manual: <prompt label>"). The menu's
 * items load on first pointer or focus (`SendToMenu`), and "sent" counts
 * only a link whose rule is still in the agreement, read through the
 * route's own `exists`, without the hand-off registry. A rule the agreement
 * already has says so inside the menu, and an example line can't be sent.
 */

import { SendToMenu } from "@/components/handoff/send-to-menu";
import { findLink } from "@/lib/handoffs/links";
import { agreementRuleRoute } from "@/lib/handoffs/targets/agreement-rule";
import type { HandoffLink } from "@/lib/handoffs/types";
import type { KnowHead, SectionItem } from "@/lib/stores/workspace-types";
import { RULE_TEXT_MAX } from "@/lib/working-agreement/model";
import { cutText } from "@/lib/utils/cut-text";

const KNOW_TOOL = "know-each-other";

/** What the route is called in this menu: Kickoff's name for it, so it reads the same everywhere. */
export const AGREEMENT_RULE_LABEL = "Working Agreement rule";

/** Why an example's answer can't be sent. */
export const EXAMPLE_NOT_SENT = "Example lines can't be sent.";

/** An item's links that still reach their target: a rule deleted since can be proposed again. */
export function liveSentTo(links: readonly HandoffLink[] | undefined): HandoffLink[] {
  const link = findLink(links, "agreement-rule");
  return link && agreementRuleRoute.exists(link.targetId) ? [link] : [];
}

export function AnswerSend({
  profileId,
  head,
  item,
  getLinks,
  onLinksChange,
  example,
}: {
  profileId: string;
  head: KnowHead;
  item: SectionItem;
  /** The answer's newest links, read from the store. */
  getLinks: () => readonly HandoffLink[] | undefined;
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
  /**
   * An example person's answer can't be sent: the first one says why, the
   * rest only go grey, so the reason shows once.
   */
  example: "first" | "rest" | null;
}) {
  const title = cutText(item.text.replace(/\s+/g, " ").trim(), RULE_TEXT_MAX);
  return (
    <SendToMenu
      routes={["agreement-rule"]}
      item={{
        title,
        description: `From a user manual: ${head.label}`,
        sourceRef: { tool: KNOW_TOOL, id: item.id, doc: profileId },
      }}
      sentTo={liveSentTo(item.sentTo)}
      getLinks={() => liveSentTo(getLinks())}
      onLinksChange={onLinksChange}
      itemLabels={{ "agreement-rule": AGREEMENT_RULE_LABEL }}
      disabled={example === "rest"}
      disabledReason={example === "first" ? EXAMPLE_NOT_SENT : null}
    />
  );
}
