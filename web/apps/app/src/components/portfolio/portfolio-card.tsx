import Link from "next/link";
import { ArrowUpRight, FlaskConical, Loader2, MapPin, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RiskChip } from "@/components/charts/risk";
import { fmtDate, fmtMoney, fmtPct } from "@/lib/format";
import { toLevel } from "@/lib/risk";
import type { Portfolio } from "@/lib/types";

export function StatusBadge({ p }: { p: Portfolio }) {
  if (p.status === "complete") return <Badge variant="success">Assessed</Badge>;
  if (p.status === "assessing") return <Badge variant="warning"><Loader2 className="size-3 animate-spin" />Assessing {Math.round(p.progress * 100)}%</Badge>;
  if (p.status === "failed") return <Badge variant="danger">Failed</Badge>;
  return <Badge variant="secondary">{p.needs_review ? "Needs review" : "Ready to assess"}</Badge>;
}

export function PortfolioCard({ p }: { p: Portfolio }) {
  const lvl = toLevel(p.headline?.overall);
  return (
    <Link href={`/portfolios/${p.id}`} className="group card-surface relative flex flex-col gap-4 p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop" data-testid="portfolio-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold">{p.name}</h3>
            {p.is_sample && <Badge variant="outline" className="gap-1 px-1.5 text-[10px]"><FlaskConical className="size-3" />Sample</Badge>}
          </div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">{p.entity ?? "No reporting entity"}</div>
        </div>
        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
      </div>
      <div className="flex flex-wrap items-center gap-2"><StatusBadge p={p} />{p.needs_review > 0 && p.status !== "complete" && <Badge variant="warning"><TriangleAlert className="size-3" />{p.needs_review} to review</Badge>}</div>
      <div className="grid grid-cols-3 gap-3 border-t pt-4 text-sm">
        <div><div className="eyebrow">Sites</div><div className="mt-1 flex items-center gap-1 font-semibold tabular"><MapPin className="size-3.5 text-muted-foreground" />{p.sites}</div></div>
        <div><div className="eyebrow">Value</div><div className="mt-1 font-semibold tabular">{fmtMoney(p.total_value)}</div></div>
        <div><div className="eyebrow">Vulnerable</div><div className="mt-1 font-semibold tabular">{p.headline ? fmtPct(p.headline.any_vulnerable_share) : "–"}</div></div>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{fmtDate(p.assessed_at ?? p.created_at)}</span>
        {lvl ? <span className="flex items-center gap-1.5">Overall, SSP5-8.5 2050 <RiskChip level={lvl} score={p.headline!.overall} size="sm" showName={false} /></span> : null}
      </div>
    </Link>
  );
}
