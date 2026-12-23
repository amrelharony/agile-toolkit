import type { Metadata } from "next";

// The page is a client component, so its metadata lives here.
export const metadata: Metadata = {
  title: "Team roster and working agreements",
  description:
    "Set up your Scrum team roster, agree on what ready and done mean, and keep estimation guidelines and meeting times together.",
};

export default function TeamLayout({ children }: { children: React.ReactNode }) {
  return children;
}
