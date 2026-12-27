import {
  FileCode,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Frame,
  Presentation,
  type LucideIcon,
} from "lucide-react";

export type BoardExportFormat = "png" | "svg" | "jpg" | "pdf" | "frames" | "csv" | "pptx" | "json";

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
  {
    id: "svg",
    label: "SVG vector",
    icon: FileCode,
    hint: "A drawing to edit in a design app. It keeps the shapes and the words, but not text styles, icons or vote counts.",
  },
  { id: "jpg", label: "JPG image", icon: FileImage },
  { id: "pdf", label: "PDF document", icon: FileText },
  {
    id: "frames",
    label: "Frames as PDF pages",
    icon: Frame,
    hint: "One PDF with a page for each frame, in the order they are presented.",
  },
  { id: "csv", label: "CSV (text rows)", icon: FileSpreadsheet },
  {
    id: "pptx",
    label: "PowerPoint slide",
    icon: Presentation,
    hint: "Saves an .html file. Open with PowerPoint (Right-click → Open with) to embed as a slide. It keeps the shapes and the words, but not text styles, icons or vote counts.",
  },
  { id: "json", label: "JSON data", icon: FileJson },
];
