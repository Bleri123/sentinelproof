import type { Metadata } from "next";
import { FuturePage } from "@/app/components/future-page";

export const metadata: Metadata = { title: "Verify file" };

export default function VerifyPage() {
  return <FuturePage title="Verify file" description="Check the file fingerprint and independently validate its Registry proof." />;
}
