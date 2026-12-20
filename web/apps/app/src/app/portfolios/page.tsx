"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { FolderKanban, Plus, UploadCloud } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { PortfolioCard } from "@/components/portfolio/portfolio-card";

export default function PortfoliosPage() {
  const { canWrite } = useAuth();
  const q = useQuery({ queryKey: ["portfolios"], queryFn: api.portfolios, refetchInterval: (x) => (x.state.data?.some((p) => p.status === "assessing") ? 1500 : false) });
  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader title="Portfolios" description="Every list of sites you have assessed. Open one for scores, maps, roll-ups and the IFRS S2 report."
        actions={canWrite ? <Button asChild><Link href="/portfolios/new"><Plus />New portfolio</Link></Button> : undefined} />
      {q.isLoading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[200px] rounded-xl" />)}</div>
        : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} />
        : q.data!.length === 0 ? <EmptyState icon={FolderKanban} title="No portfolios yet" description={canWrite ? "Upload a CSV, Excel or GeoJSON file of your sites." : "Nothing has been shared in this workspace yet."} action={!canWrite ? undefined : <Button asChild><Link href="/portfolios/new"><UploadCloud />Upload sites</Link></Button>} />
        : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{q.data!.map((p) => <PortfolioCard key={p.id} p={p} />)}</div>}
    </div>
  );
}
