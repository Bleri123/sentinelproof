import { Construction } from "lucide-react";
import { PageHeader } from "@/app/components/ui/page-header";
import { EmptyState } from "@/app/components/ui/states";

export function FuturePage({ title, description }: { title: string; description: string }) {
  return (
    <>
      <PageHeader eyebrow="SentinelProof" title={title} description={description} />
      <EmptyState
        title="Screen in progress"
        description="The shared shell is ready. This screen will connect to the project API and its typed data contract."
        action={
          <span className="inline-flex h-9 items-center gap-2 rounded-md border border-white/[0.07] bg-white/[0.03] px-3 text-xs text-slate-400">
            <Construction className="size-3.5" />
            Planned screen
          </span>
        }
      />
    </>
  );
}
