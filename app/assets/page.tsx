import type { Metadata } from "next";
import { AssetsScreen } from "./assets-screen";

export const metadata: Metadata = { title: "Asset registry" };

export default function AssetsPage() {
  return <AssetsScreen />;
}
