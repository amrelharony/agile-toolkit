"use client";

import Link from "@/components/motion/transition-link";
import type { DecisionTemplate } from "@/lib/stores/workspace-types";
import { TEMPLATES } from "@/lib/decisions/templates";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { cn } from "@/lib/utils";
import { FORM_ART } from "./record-art";

const ORDER: readonly { template: DecisionTemplate; hint: string }[] = [
  { template: "adr", hint: "Context, options, outcome and consequences" },
  { template: "daci", hint: "Driver, Approver, Contributors, Informed" },
  { template: "rapid", hint: "Recommend, Agree, Perform, Input, Decide" },
];

/**
 * ADR | DACI | RAPID. Links rather than tabs: each form keeps its own page
 * (/decision-log, /daci, /rapid-decision), so a bookmark or a link opens
 * the right one, and the switch replaces the history entry so Back leaves
 * the log instead of flipping between forms. Every page lists the same
 * records; the form only sets what New starts with.
 */
export function TemplateSwitch({ template }: { template: DecisionTemplate }) {
  return (
    <nav aria-label="Decision form" className="min-w-0 flex-1 basis-[34rem] @container">
      {/* Equal while only the names show; the first one's words are the longest. */}
      <div className="grid grid-cols-3 gap-2 @lg:grid-cols-[1.15fr_1fr_1fr]">
        {ORDER.map(({ template: t, hint }) => {
          const active = t === template;
          return (
            <Link
              key={t}
              href={TEMPLATES[t].href}
              replace
              aria-current={active ? "page" : undefined}
              title={hint}
              className={cn(
                "min-touch-coarse flex min-w-0 flex-col items-center gap-1 rounded-md border px-2 py-2 text-center text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent @[22rem]:flex-row @[22rem]:gap-3 @[22rem]:px-2.5 @[22rem]:text-left @lg:items-start",
                active
                  ? "border-accent bg-accent/10 font-medium text-text"
                  : "border-border bg-card text-sub hover:border-accent/50 hover:text-text"
              )}
            >
              <ChoicePicture drawing={FORM_ART[t]} chosen={active} />
              <span className="min-w-0">
                {TEMPLATES[t].label}
                <span
                  className="mt-0.5 hidden text-xs font-normal text-sub @lg:block"
                  aria-hidden="true"
                >
                  {hint}
                </span>
              </span>
            </Link>
          );
        })}
        {/* Where it is narrow the tiles have no room for it: the one that is open says its own. */}
        <span className="col-span-3 text-xs text-sub @lg:hidden" aria-hidden="true">
          {ORDER.find((o) => o.template === template)?.hint}
        </span>
      </div>
    </nav>
  );
}
