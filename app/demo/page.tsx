import type { Metadata } from "next";
import { PageHeader } from "@/app/components/ui/page-header";
import { DemoScreen } from "./demo-screen";

export const metadata: Metadata = { title: "Tamper demo" };

export default function DemoPage() {
  return (
    <>
      <PageHeader
        eyebrow="Guided integrity simulation"
        title="Tamper demo"
        description="Register a sample agreement, change its payment amount, and see how SentinelProof responds to a modified file and a simulated insider edit."
      />
      <DemoScreen />
    </>
  );
}
