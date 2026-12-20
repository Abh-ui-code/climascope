"use client";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";

export function DownloadButton({ id, kind, size, variant, testId, children }: { id: string; kind: "pdf" | "xlsx"; size?: "sm" | "lg" | "default"; variant?: "outline" | "default"; testId?: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button size={size} variant={variant} loading={busy} data-testid={testId}
      onClick={async () => { setBusy(true); try { await api.downloadReport(id, kind); } catch (e) { toast.error(e instanceof Error ? e.message : "Download failed"); } finally { setBusy(false); } }}>
      {children}
    </Button>
  );
}
