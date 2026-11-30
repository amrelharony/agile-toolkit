import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { CoachingStudioClient } from "./coaching-studio-client";

export const metadata: Metadata = toolMetadata("coaching-studio");

export default function Page() {
  return <CoachingStudioClient />;
}
