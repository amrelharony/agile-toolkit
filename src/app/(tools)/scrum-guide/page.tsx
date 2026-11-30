import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { ScrumGuideClient } from "./scrum-guide-client";

export const metadata: Metadata = toolMetadata("scrum-guide");

export default function Page() {
  return <ScrumGuideClient reader={null} />;
}
