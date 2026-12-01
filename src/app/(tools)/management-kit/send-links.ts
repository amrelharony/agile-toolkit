/**
 * What the kit's sends to the Working Agreement share: the route's name in
 * every menu (Kickoff's, so it reads the same everywhere), and the links
 * that still reach their rule, so a rule deleted since can be proposed
 * again. The Delegation tab's areas and the Values tab's lines use both.
 */

import { findLink } from "@/lib/handoffs/links";
import { agreementRuleRoute } from "@/lib/handoffs/targets/agreement-rule";
import type { HandoffLink } from "@/lib/handoffs/types";

/** What the route is called in this menu: Kickoff's name for it, so it reads the same everywhere. */
export const AGREEMENT_RULE_LABEL = "Working Agreement rule";

/** An item's links that still reach their rule: a rule deleted since can be proposed again. */
export function liveSentTo(links: readonly HandoffLink[] | undefined): HandoffLink[] {
  const link = findLink(links, "agreement-rule");
  return link && agreementRuleRoute.exists(link.targetId) ? [link] : [];
}
