import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { QuizClient } from "./quiz-client";

export const metadata: Metadata = toolMetadata("quiz");

export default function Page() {
  return <QuizClient />;
}
