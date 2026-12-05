import type { Metadata } from "next";
import { FuturePage } from "@/app/components/future-page";

export const metadata: Metadata = { title: "Register asset" };

export default function RegisterPage() {
  return <FuturePage title="Register asset" description="Hash a file locally, prepare its integrity record, and anchor a new TAR." />;
}
