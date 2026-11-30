import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { TeamAssessmentsClient } from "./team-assessments-client";

export const metadata: Metadata = toolMetadata("team-assessments");

export default function Page() {
  return <TeamAssessmentsClient />;
}
