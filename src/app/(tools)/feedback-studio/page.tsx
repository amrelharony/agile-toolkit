import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { FeedbackStudioClient } from "./feedback-studio-client";

export const metadata: Metadata = toolMetadata("feedback-studio");

export default function Page() {
  return <FeedbackStudioClient />;
}
