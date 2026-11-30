import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { KnowEachOtherClient } from "./know-each-other-client";

export const metadata: Metadata = toolMetadata("know-each-other");

export default function Page() {
  return <KnowEachOtherClient />;
}
