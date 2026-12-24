import type { Metadata } from "next";
import { AIRedTeamClient } from "./ai-red-team-client";

export const metadata: Metadata = {
  title: "AI Red-Team Session Log",
  description:
    "Adversarial-prompt session record: attack vectors, which still work, are fixed or were stopped.",
};

export default function Page() {
  return <AIRedTeamClient />;
}
