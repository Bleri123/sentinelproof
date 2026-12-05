import type { Metadata } from "next";
import { FuturePage } from "@/app/components/future-page";

export const metadata: Metadata = { title: "Tamper demo" };

// Placeholder until the guided tamper demo (#9) lands.
export default function DemoPage() {
  return (
    <FuturePage
      title="Tamper demo"
      description="Register a contract, change one amount, and watch verification catch it, including an insider who edits the stored record."
    />
  );
}
