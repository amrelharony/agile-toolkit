import type { ReactNode } from "react";

/**
 * A choice's visible name above its toggle group. The group carries the
 * same name for screen readers (its `label`), so this text is hidden from
 * them and never read twice.
 */
export function ChoiceLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium text-text" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  );
}
