import { useEffect, useRef } from "react";

/** Calls `report(true)` while a form is open, and `report(false)` once it closes or leaves the page. */
export function useReportsOpen(open: boolean, report: (open: boolean) => void): void {
  const latest = useRef(report);
  latest.current = report;
  useEffect(() => {
    if (!open) return;
    latest.current(true);
    return () => latest.current(false);
  }, [open]);
}
