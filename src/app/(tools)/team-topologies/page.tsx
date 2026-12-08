import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { TeamTopologiesClient } from "./team-topologies-client";

export const metadata: Metadata = toolMetadata("team-topologies");

export default function Page() {
  return <TeamTopologiesClient />;
}
