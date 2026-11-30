import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { HiringKitClient } from "./hiring-kit-client";

export const metadata: Metadata = toolMetadata("hiring-kit");

export default function Page() {
  return <HiringKitClient />;
}
