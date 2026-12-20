"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const useMeta = () => useQuery({ queryKey: ["meta"], queryFn: api.meta, staleTime: 3600_000 });
export const useMethodology = () => useQuery({ queryKey: ["methodology"], queryFn: api.methodology, staleTime: 3600_000 });

export const usePortfolio = (id: string) =>
  useQuery({
    queryKey: ["portfolio", id],
    queryFn: () => api.portfolio(id),
    refetchInterval: (q) => (q.state.data?.status === "assessing" ? 900 : false),
  });
