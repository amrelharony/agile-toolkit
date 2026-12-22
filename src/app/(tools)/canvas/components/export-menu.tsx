"use client";

import {
  Download,
  FileCode,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Presentation,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { preloadImageExport } from "@/lib/whiteboard/export";

export type BoardExportFormat = "png" | "svg" | "jpg" | "pdf" | "csv" | "pptx" | "json";

export interface BoardExportOption {
  id: BoardExportFormat;
  label: string;
  icon: LucideIcon;
  /** Extra help on hover, where the format needs it. */
  hint?: string;
}

/** The board's export formats, in menu order: one list for every place
 *  that offers them, so they can't drift apart. */
export const BOARD_EXPORT_FORMATS: readonly BoardExportOption[] = [
  { id: "png", label: "PNG image", icon: FileImage },
  { id: "svg", label: "SVG vector", icon: FileCode },
  { id: "jpg", label: "JPG image", icon: FileImage },
  { id: "pdf", label: "PDF (print)", icon: FileText },
  { id: "csv", label: "CSV (text rows)", icon: FileSpreadsheet },
  {
    id: "pptx",
    label: "PowerPoint slide",
    icon: Presentation,
    hint: "Saves an .html file. Open with PowerPoint (Right-click → Open with) to embed as a slide.",
  },
  { id: "json", label: "JSON data", icon: FileJson },
];

/**
 * The action bar's Export button and its menu of formats. A Radix menu: it
 * closes on a tap or click outside and on Escape (which doesn't reach the
 * board, so the selection stays), the arrow keys move through the formats,
 * focus goes back to the button, and on touch every row is 44 px. The
 * hand-built list it replaces only closed when the mouse left it or a
 * format was picked, so a tap elsewhere on a phone left it open.
 */
export function ExportMenu({ onExport }: { onExport: (format: BoardExportFormat) => void }) {
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) preloadImageExport();
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          title="Export the board"
          aria-label="Export the board"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">Export</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[160px] bg-surface border-border">
        {BOARD_EXPORT_FORMATS.map(({ id, label, icon: Icon, hint }) => (
          <DropdownMenuItem
            key={id}
            onSelect={() => onExport(id)}
            title={hint}
            className="cursor-pointer text-text"
          >
            <Icon className="text-sub" aria-hidden="true" />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
