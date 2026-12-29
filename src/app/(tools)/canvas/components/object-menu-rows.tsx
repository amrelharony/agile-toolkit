"use client";

import { Fragment } from "react";
import { Check } from "lucide-react";
import { Sticker } from "@/components/ink/sticker";
import {
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  ObjectMenuGroup,
  SelectionAction,
  SelectionActionId,
} from "../hooks/use-selection-actions";
import { cn } from "@/lib/utils";
import { BOARD_Z } from "../lib/layers";
import { useBoardPortal } from "./board-portal-host";

/** Touch rows reach 44 px (the primitives' own TOUCH_ROW does the padding). */
export const OBJECT_MENU_ITEM = "pointer-coarse:min-h-11";
/** Delete, set apart in the danger colour. */
const DESTRUCTIVE_ITEM = `${OBJECT_MENU_ITEM} text-danger focus:bg-danger/10 focus:text-danger`;

/**
 * One of the selection's actions as a menu row, with its key at the end
 * ("Ctrl+D"): shown to a mouse, named to a screen reader with
 * aria-keyshortcuts, left off on a touch screen. A colour choice shows its
 * swatch in place of the icon; one of a set of choices (`checked`) is a
 * radio row, and something turned on and off (`pressed`) a checkbox row,
 * each ticked when it's on.
 */
export function ObjectMenuRow({ action }: { action: SelectionAction }) {
  const Icon = action.icon;
  const role =
    action.checked !== undefined
      ? { role: "menuitemradio", "aria-checked": action.checked }
      : action.pressed !== undefined
        ? { role: "menuitemcheckbox", "aria-checked": action.pressed }
        : {};
  return (
    <DropdownMenuItem
      className={action.destructive ? DESTRUCTIVE_ITEM : OBJECT_MENU_ITEM}
      onSelect={action.run}
      aria-keyshortcuts={action.ariaKeys}
      {...role}
    >
      {action.swatch ? (
        <span
          aria-hidden="true"
          className="h-4 w-4 shrink-0 rounded-full border border-border"
          style={{ background: action.swatch }}
        />
      ) : (
        <Icon aria-hidden="true" />
      )}
      {action.label}
      {(action.checked || action.pressed) && <Check aria-hidden="true" className="ml-auto" />}
      {action.shortcut && (
        <DropdownMenuShortcut aria-hidden="true" className="pl-4 pointer-coarse:hidden">
          {action.shortcut}
        </DropdownMenuShortcut>
      )}
    </DropdownMenuItem>
  );
}

/** A stamp, one of six in a row: on or off, as the menu's checkbox rows are. */
function GlyphItem({ action }: { action: SelectionAction }) {
  return (
    <DropdownMenuItem
      role="menuitemcheckbox"
      aria-checked={action.pressed ?? false}
      aria-label={action.label}
      title={action.label}
      onSelect={action.run}
      className={cn(
        "flex-1 justify-center px-1 text-base pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        action.pressed && "bg-accent/20"
      )}
    >
      <Sticker emoji={action.glyph ?? ""} className="h-6 w-6" />
    </DropdownMenuItem>
  );
}

/**
 * One group of the object menu (objectMenuGroups): its rows, one row with
 * them side by side (the stamps), or one row that opens them (Arrange ▸),
 * whose submenu stands over the board's layers as its menu does.
 */
export function ObjectMenuGroupRows({
  group,
  items,
}: {
  group: ObjectMenuGroup;
  items: Record<SelectionActionId, SelectionAction>;
}) {
  const host = useBoardPortal();
  if (group.inline) {
    return (
      <div role="group" aria-label={group.inline} className="flex">
        {group.ids.map((id) => (
          <GlyphItem key={id} action={items[id]} />
        ))}
      </div>
    );
  }
  const rows = group.ids.map((id) => <ObjectMenuRow key={id} action={items[id]} />);
  if (!group.submenu) return <>{rows}</>;
  const { icon: Icon, onOpen } = group.submenu;
  return (
    <DropdownMenuSub
      onOpenChange={(open) => {
        if (open) onOpen?.();
      }}
    >
      <DropdownMenuSubTrigger className={OBJECT_MENU_ITEM}>
        <Icon aria-hidden="true" />
        {group.submenu.label}
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal container={host ?? undefined}>
        <DropdownMenuSubContent
          className="min-w-[12rem]"
          data-canvas-export-ignore="true"
          style={{ zIndex: BOARD_Z.objectMenu }}
        >
          {rows}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

/** Every group, a separator between neighbours. */
export function ObjectMenuGroups({
  groups,
  items,
}: {
  groups: readonly ObjectMenuGroup[];
  items: Record<SelectionActionId, SelectionAction>;
}) {
  return (
    <>
      {groups.map((g, i) => (
        <Fragment key={g.id}>
          {i > 0 && <DropdownMenuSeparator />}
          <ObjectMenuGroupRows group={g} items={items} />
        </Fragment>
      ))}
    </>
  );
}
