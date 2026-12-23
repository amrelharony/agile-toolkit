import { Palette, Tag, UserRound, Vote, type LucideIcon } from "lucide-react";
import type { GroupBy } from "./group-by";

/** Sort into groups, as its menus offer it: the list's, the More sheet's and the Align menu's. */
export const SORT_CHOICES: readonly { by: GroupBy; label: string; icon: LucideIcon }[] = [
  { by: "color", label: "By colour", icon: Palette },
  { by: "person", label: "By person", icon: UserRound },
  { by: "tag", label: "By tag", icon: Tag },
  { by: "votes", label: "By votes", icon: Vote },
];
