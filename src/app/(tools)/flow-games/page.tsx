import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { FlowGamesClient } from "./flow-games-client";

export const metadata: Metadata = toolMetadata("flow-games");

export default function Page() {
  return <FlowGamesClient />;
}
