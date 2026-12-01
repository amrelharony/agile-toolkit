import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { GuideReader } from "./guide-reader";
import { ScrumGuideClient } from "./scrum-guide-client";

export const metadata: Metadata = toolMetadata("scrum-guide");

/** The Guide's Reader renders here, on the server, so its text is HTML and not page JavaScript. */
export default function Page() {
  return <ScrumGuideClient reader={<GuideReader />} />;
}
