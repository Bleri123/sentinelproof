import type { Metadata } from "next";
import { PageHeader } from "@/app/components/ui/page-header";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Register asset" };

export default function RegisterPage() {
  return (
    <>
      <PageHeader
        eyebrow="New integrity record"
        title="Register an asset"
        description="Create a tamper-evident fingerprint for a document or digital asset. The file stays on this device."
      />
      <RegisterForm />
    </>
  );
}
