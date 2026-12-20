"use client";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { Suspense } from "react";
import { RotateCw } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { usePortfolio } from "@/hooks/use-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, PageHeader } from "@/components/layout/page";
import { ReviewView } from "@/components/portfolio/review-view";
import { AssessingView } from "@/components/portfolio/assessing-view";
import { ResultsView } from "@/components/portfolio/results-view";

export default function PortfolioPage() {
  const { id } = useParams<{ id: string }>();
  const q = usePortfolio(id);
  const qc = useQueryClient();
  const router = useRouter();
  const run = useMutation({ mutationFn: () => api.runAssessment(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["portfolio", id] }), onError: (e: Error) => toast.error(e.message) });
  const pf = q.data;

  if (q.isLoading) return <div className="mx-auto max-w-[1360px] space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-96 rounded-xl" /></div>;
  if (q.error || !pf) return <div className="mx-auto max-w-2xl pt-10"><ErrorState error={q.error ?? new Error("Portfolio not found")} retry={() => q.refetch()} /><Button className="mt-4" variant="outline" onClick={() => router.push("/portfolios")}>Back to portfolios</Button></div>;

  if (pf.status === "complete")
    return <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}><ResultsView pf={pf} /></Suspense>;

  return (
    <div className="mx-auto max-w-[1360px]">
      <PageHeader crumbs={[{ label: "Portfolios", href: "/portfolios" }, { label: pf.name }]} eyebrow={pf.status === "assessing" ? "Assessing" : "Step 2 of 3 · Review locations"}
        title={pf.status === "assessing" ? `Scoring ${pf.name}` : pf.name}
        description={pf.status === "draft" ? "Check that every site is in the right place. Amber rings need a look: place the pin, type coordinates or confirm the match." : undefined} />
      {pf.status === "assessing" && <AssessingView pf={pf} />}
      {pf.status === "failed" && (
        <div className="space-y-4"><div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm"><div className="font-semibold">The assessment did not finish</div><div className="mt-1 text-muted-foreground" data-testid="failed-msg">{pf.error}</div>
          <Button className="mt-4" loading={run.isPending} onClick={() => run.mutate()}><RotateCw />Try again</Button></div><ReviewView pf={pf} /></div>
      )}
      {pf.status === "draft" && <ReviewView pf={pf} />}
    </div>
  );
}
