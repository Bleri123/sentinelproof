import type { Metadata } from "next";
import { PageHeader } from "@/app/components/ui/page-header";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Verify file" };

export default function VerifyPage() {
  return (
    <>
      <PageHeader
        eyebrow="Independent integrity check"
        title="Verify a file"
        description="Check whether a file matches a registered fingerprint and confirm the record against its on-chain checksum."
      />
      <VerifyForm />
    </>
  );
}
