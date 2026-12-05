import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/app/components/ui/states";
import { AssetDetailsScreen } from "./asset-details-screen";

export const metadata: Metadata = { title: "Asset details" };
export const instant = false;

export default function AssetDetailsPage({ params }: PageProps<"/assets/[id]">) {
  return (
    <Suspense fallback={<div className="surface-card rounded-xl p-6"><LoadingState label="Loading asset" /></div>}>
      {params.then(({ id }) => <AssetDetailsScreen key={id} assetId={id} />)}
    </Suspense>
  );
}
