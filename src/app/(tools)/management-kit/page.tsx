import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { ManagementKitClient } from "./management-kit-client";

export const metadata: Metadata = toolMetadata("management-kit");

export default function Page() {
  return <ManagementKitClient />;
}
