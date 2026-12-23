"use client";

import { PRICE_LISTS, PROVIDER_META } from "@/lib/llm/pricing";
import { longDate } from "@/lib/llm/model-status";
import { priceCaveats } from "@/lib/llm/price-note";
import type { ProviderId } from "@/lib/llm/types";
import { cn } from "@/lib/utils";

/**
 * Where a model's price comes from and how old it is, with a link to the
 * vendor's own page. Goes beside a cost worked out from our price table.
 */
export function PriceNote({
  provider,
  modelId,
  className,
}: {
  provider: ProviderId;
  modelId: string;
  className?: string;
}) {
  const { url, checkedOn } = PRICE_LISTS[provider];
  return (
    <p className={cn("text-xs text-sub", className)}>
      Prices checked on {longDate(checkedOn)} against{" "}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-accent underline-offset-2 hover:underline"
      >
        {PROVIDER_META[provider].company}&apos;s price page
      </a>
      . {priceCaveats(provider, modelId).join(" ")}
    </p>
  );
}
