/**
 * How old our prices are, and what one of them leaves out: the words that go
 * beside a cost worked out from the price table (components/ai/price-note.tsx
 * shows them; the Token-Cost Tracker's notice uses the date alone).
 */

import { isoDayNumber } from "@/lib/sprints/calendar";
import { todayLocalISO } from "@/lib/utils/formatters";
import { longDate } from "./model-status";
import { pricedModel, PRICE_LISTS, PROVIDER_META } from "./pricing";
import { PROVIDER_IDS } from "./registry";
import type { ProviderId } from "./types";

/** After this many days without a look at the vendor's page, a price may well have changed. */
const OLD_AFTER_DAYS = 90;

function isOld(checkedOn: string, today: string): boolean {
  const from = isoDayNumber(checkedOn);
  const to = isoDayNumber(today);
  return from !== null && to !== null && to - from > OLD_AFTER_DAYS;
}

/** True once a vendor's prices were last checked more than 90 days ago. */
export function pricesAreOld(provider: ProviderId, today: string = todayLocalISO()): boolean {
  return isOld(PRICE_LISTS[provider].checkedOn, today);
}

/** For a text about every vendor at once: "checked on 23 December 2026", by the oldest list. */
export function pricesCheckedText(today: string = todayLocalISO()): string {
  const oldest = PROVIDER_IDS.map((id) => PRICE_LISTS[id].checkedOn).sort()[0];
  const checked = `checked on ${longDate(oldest)}`;
  return isOld(oldest, today) ? `${checked}, so they may have changed` : checked;
}

/** What to know about a model's price besides its date, as sentences. */
export function priceCaveats(
  provider: ProviderId,
  modelId: string,
  today: string = todayLocalISO()
): string[] {
  const model = pricedModel(provider, modelId, today);
  const { currency } = PRICE_LISTS[provider];
  const free = model?.price?.every((n) => n === 0);
  const out: string[] = [];
  if (pricesAreOld(provider, today)) out.push("They may have changed since.");
  if (currency && !free) {
    out.push(`Converted from ${currency.name}, at ${currency.perUsd.toFixed(2)} to the dollar.`);
  }
  if (model?.longPrompt) {
    out.push(
      `A request with a prompt over ${model.longPrompt.over.toLocaleString("en-US")} tokens costs more.`
    );
  }
  if (model?.nextPrice && today < model.nextPrice.from) {
    out.push(
      `${PROVIDER_META[provider].company} changes this price on ${longDate(model.nextPrice.from)}.`
    );
  }
  return out;
}
