import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { CommunityOfPracticeClient } from "./community-of-practice-client";

export const metadata: Metadata = toolMetadata("community-of-practice");

export default function Page() {
  return <CommunityOfPracticeClient />;
}
