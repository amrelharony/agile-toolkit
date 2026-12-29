import { PresenceBadge } from "@/app/(tools)/canvas/components/presence-badge";
import type { InkTone } from "@/lib/ink/types";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

export type GuestRole = "editor" | "commenter" | "viewer";

/** What each role may do, as one thing to do it with: a pen, a balloon, an open eye. */
const ROLE_MARK: Record<GuestRole, { paint: string; tone: InkTone; line: string }> = {
  editor: {
    paint: "M3.4 20.4L5 14.6L16.4 3.2Q19.6 2.6 20.8 7.2L9.4 18.8Z",
    tone: "warning",
    line: nib(
      "M3.4 20.4L5 14.6L16.4 3.2Q19.6 2.6 20.8 7.2L9.4 18.8L3.4 20.4M5 14.6Q8.4 15 9.4 18.8M13.8 5.8Q17.2 6.4 18.2 9.8",
      2.1,
      3
    ),
  },
  commenter: {
    paint:
      "M3 10.6Q3.4 3.8 12 3.6Q20.8 3.8 21 10.4Q20.6 17 12.6 17.2Q9.4 20.6 5.6 21.2Q7 18.8 6.8 16.2Q3.2 14.4 3 10.6Z",
    tone: "success",
    line: nib(
      "M6.8 16.2Q3.2 14.4 3 10.6Q3.4 3.8 12 3.6Q20.8 3.8 21 10.4Q20.6 17 12.6 17.2Q9.4 20.6 5.6 21.2Q7 18.8 6.8 16.2M8 9L16 8.8M8.2 12.4L13.4 12.2",
      2.1,
      5
    ),
  },
  viewer: {
    paint: "M2.4 12.6Q6.8 5.8 12.2 5.8Q17.6 6 21.6 12.2Q17.4 18.4 12 18.4Q6.4 18.2 2.4 12.6Z",
    tone: "accent",
    line:
      nib(
        "M2.4 12.6Q6.8 5.8 12.2 5.8Q17.6 6 21.6 12.2Q17.4 18.4 12 18.4Q6.4 18.2 2.4 12.6",
        2.1,
        7
      ) + "M12 8.6a3.5 3.5 0 1 0 .01 0Z",
  },
};

/** A guest's role: its word on a slip of paper, with what it lets them do drawn before it. */
export function RoleTag({ role, className }: { role: GuestRole; className?: string }) {
  const mark = ROLE_MARK[role] ?? ROLE_MARK.viewer;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-[7px_5px_8px_4px/5px_8px_4px_7px] border border-sub bg-card px-1.5 py-px text-xs font-semibold text-text",
        className
      )}
      data-role-tag={role}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" focusable="false">
        <path className={cn("ink-paint", `ink-fill-${mark.tone}`)} d={mark.paint} />
        <path className="ink-fill-ink" d={mark.line} />
      </svg>
      <span className="capitalize">{role}</span>
    </span>
  );
}

/**
 * Who a guest is on a shared page: their badge in the colour they chose, which
 * the others see on their pointer, their name and what they may do.
 */
export function GuestIdentity({
  name,
  color,
  role,
  truncate = false,
  className,
}: {
  name: string;
  color: string;
  role?: GuestRole;
  /** One line whatever its length, for a row with no second one. */
  truncate?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1.5", className)}>
      <PresenceBadge name={name} color={color} className="-my-1 h-6 w-6" />
      <span className={cn("min-w-0 text-text", truncate ? "truncate" : "[overflow-wrap:anywhere]")}>
        {name}
      </span>
      {role && <RoleTag role={role} />}
    </span>
  );
}
