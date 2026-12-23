import type { Metadata } from "next";

// The page is a client component, so its metadata lives here.
export const metadata: Metadata = {
  title: "AI, product and engineering tools",
  description:
    "Explore free tools for AI product design, software reliability, security and strategy. Pick a tool for your team or add it to the main Agile Toolkit menu.",
};

export default function MoreToolsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
