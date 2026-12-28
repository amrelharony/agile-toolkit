import type { Metadata } from "next";
import { AISafetyChecklistClient } from "./ai-safety-checklist-client";

export const metadata: Metadata = {
  title: "AI Safety Review Checklist",
  description:
    "Pre-launch checklist: data privacy, injection and jailbreak tests, what the AI may do and look up, content policy, NIST RMF alignment.",
};

export default function Page() {
  return <AISafetyChecklistClient />;
}
