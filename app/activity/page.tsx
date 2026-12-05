import type { Metadata } from "next";
import { FuturePage } from "@/app/components/future-page";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage() {
  return <FuturePage title="Activity" description="Review registrations, verification outcomes, versions, and service events." />;
}
