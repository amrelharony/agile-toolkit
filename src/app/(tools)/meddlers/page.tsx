import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { MeddlersClient } from "./meddlers-client";

export const metadata: Metadata = toolMetadata("meddlers");

export default function Page() {
  return <MeddlersClient />;
}
