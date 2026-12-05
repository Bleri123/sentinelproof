import type { Metadata } from "next";
import { FuturePage } from "@/app/components/future-page";

export const metadata: Metadata = { title: "Asset registry" };

export default function AssetsPage() {
  return <FuturePage title="Asset registry" description="Search, filter, and inspect registered assets and version history." />;
}
