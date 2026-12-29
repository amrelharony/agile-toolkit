import { PersonBadge, initialsOf } from "@/components/ink/person-badge";

/** "Priya (PM)" is a P: what stands in brackets after a name is a role, not a surname. */
const withoutRole = (name: string) => name.replace(/\s*\([^)]*\)?\s*$/, "").trim() || name;

/** Somebody's initials in their own paint, for a name typed on a retro. Decorative. */
export function OwnerBadge({ name, className }: { name: string; className?: string }) {
  return <PersonBadge name={name} initials={initialsOf(withoutRole(name))} className={className} />;
}
