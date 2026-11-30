import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { SmGrowthClient } from "./sm-growth-client";

export const metadata: Metadata = toolMetadata("sm-growth");

export default function Page() {
  return <SmGrowthClient />;
}
