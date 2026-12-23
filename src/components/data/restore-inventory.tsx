"use client";

import type { InventoryRow } from "@/lib/data/backup-inventory";

function cell(value: InventoryRow["file"]): string {
  if (value === "unreadable") return "Can't be read";
  if (typeof value === "number") return String(value);
  return value ? "Yes" : "No";
}

const GROUPS: ReadonlyArray<{ group: InventoryRow["group"]; title: string }> = [
  { group: "workspace", title: "Workspace (shared by many tools)" },
  { group: "other", title: "Tools and settings" },
];

/**
 * What a backup file holds against what this browser holds now, for the
 * restore confirmation (audit D02/S12): the workspace's lists as counts,
 * then each tool, so a visitor can see what will be replaced before it is.
 */
export function RestoreInventory({ rows }: { rows: readonly InventoryRow[] }) {
  if (rows.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <caption className="pb-1 text-left text-xs text-sub">
        What the file holds, and what this browser holds now
      </caption>
      <thead>
        <tr className="text-xs text-sub">
          <th scope="col" className="py-1 text-left font-normal">
            Data
          </th>
          <th scope="col" className="py-1 pl-3 text-right font-normal">
            In the file
          </th>
          <th scope="col" className="py-1 pl-3 text-right font-normal">
            Here now
          </th>
        </tr>
      </thead>
      {GROUPS.map(({ group, title }) => {
        const inGroup = rows.filter((row) => row.group === group);
        if (inGroup.length === 0) return null;
        return (
          <tbody key={group}>
            <tr>
              <th colSpan={3} scope="colgroup" className="pb-1 pt-2 text-left text-xs text-sub">
                {title}
              </th>
            </tr>
            {inGroup.map((row) => (
              <tr key={row.label} className="border-t border-border">
                <th scope="row" className="py-1 text-left font-medium text-text">
                  {row.label}
                </th>
                <td className="py-1 pl-3 text-right tabular-nums text-text">{cell(row.file)}</td>
                <td className="py-1 pl-3 text-right tabular-nums text-text">{cell(row.here)}</td>
              </tr>
            ))}
          </tbody>
        );
      })}
    </table>
  );
}
