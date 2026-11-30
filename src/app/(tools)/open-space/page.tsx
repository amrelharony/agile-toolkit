import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { OpenSpaceClient } from "./open-space-client";

export const metadata: Metadata = toolMetadata("open-space");

export default function Page() {
  return <OpenSpaceClient />;
}
