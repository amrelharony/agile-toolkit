import { payloadRows } from "@/lib/history/payload-text";
import { cn } from "@/lib/utils";

/**
 * What an event carried, field by field, in the opened row of the tool
 * history drawer and of the History page. It was the stored JSON, whose
 * names and ids mean nothing to a reader; the exports keep all of it.
 */
export function EventDetails({ payload, className }: { payload: unknown; className?: string }) {
  const rows = payloadRows(payload);
  if (rows.length === 0) {
    return <p className={cn("text-xs text-sub", className)}>Nothing more was noted.</p>;
  }
  return (
    <dl
      className={cn(
        "space-y-1 rounded border border-border bg-[var(--card)] p-2 text-xs [overflow-wrap:anywhere]",
        className
      )}
    >
      {rows.map(([name, text], i) => (
        <div key={i}>
          <dt className="inline text-sub">{name}: </dt>
          <dd className="inline whitespace-pre-wrap text-text">
            <bdi>{text}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
