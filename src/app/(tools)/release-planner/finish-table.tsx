import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { formatDay } from "@/lib/sprints/release-forecast";
import { type FinishRow, thresholdNote, thresholdText, shareText } from "./finish-evidence";

export function FinishTable({ rows, unit }: { rows: FinishRow[]; unit: "Weeks" | "Sprints" }) {
  const columns: DataTableColumn<FinishRow>[] = [
    {
      key: "threshold",
      header: "Threshold",
      primary: true,
      cell: (r) => <span className="font-data font-bold text-text">{thresholdText(r)}</span>,
    },
    { key: "periods", header: unit, align: "right", cell: (r) => r.periods ?? "—" },
    {
      key: "date",
      header: "Done by",
      cell: (r) => (r.date ? <strong>{formatDay(r.date)}</strong> : "Beyond the horizon"),
    },
    {
      key: "done",
      header: "Runs finished",
      cell: (r) => (
        <span className="font-data">
          {shareText(r)}
          {r.date ? "" : " by the horizon"}
        </span>
      ),
    },
  ];
  return (
    <div className="space-y-2" data-testid="finish-evidence">
      <p className="text-sm text-sub">{thresholdNote}</p>
      <DataTable columns={columns} rows={rows} rowKey={(r) => r.date ?? "unreached"} />
    </div>
  );
}
