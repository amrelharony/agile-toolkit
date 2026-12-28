"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { History } from "lucide-react";
import { part } from "@/components/shared/page-part";
import { Button, type ButtonProps } from "@/components/ui/button";
import type { ToolId } from "@/lib/history/types";

const ImportHistoryDialog = dynamic(
  part(() => import("./import-history-dialog").then((m) => m.ImportHistoryDialog)),
  { ssr: false }
);

/**
 * "Bring in past work": opens the import of a tracker's history. The dialog
 * and its readers load on the first click, so the pages that offer it don't
 * carry them.
 */
export function ImportHistoryButton({
  toolId,
  variant = "toolkit",
  className,
}: {
  /** The page it is on, for the activity log. */
  toolId: ToolId;
  variant?: ButtonProps["variant"];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        type="button"
        size="sm"
        variant={variant}
        className={className}
        aria-haspopup="dialog"
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        <History aria-hidden="true" />
        Bring in past work
      </Button>
      {used && (
        <ImportHistoryDialog open={open} onOpenChange={setOpen} toolId={toolId} opener={button} />
      )}
    </>
  );
}
