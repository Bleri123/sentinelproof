import type { Metadata } from "next";
import { FuturePage } from "@/app/components/future-page";

export const metadata: Metadata = { title: "Asset details" };
export const instant = false;

export default function AssetDetailsPage() {
  return <FuturePage title="Asset details" description="Review file integrity, Registry proof, version history, and verification history." />;
}
