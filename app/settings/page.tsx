import type { Metadata } from "next";
import { FuturePage } from "@/app/components/future-page";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <FuturePage title="Settings" description="Review workspace and local network configuration. Registry secrets stay out of the browser." />;
}
