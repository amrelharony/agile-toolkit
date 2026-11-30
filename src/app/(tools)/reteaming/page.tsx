import type { Metadata } from "next";
import { toolMetadata } from "@/lib/seo/tool-metadata";
import { ReteamingClient } from "./reteaming-client";

export const metadata: Metadata = toolMetadata("reteaming");

export default function Page() {
  return <ReteamingClient />;
}
