import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { TrainingPlannerClient } from "./training-planner-client";

export const metadata: Metadata = toolMetadata("training-planner");

export default function Page() {
  return <TrainingPlannerClient />;
}
