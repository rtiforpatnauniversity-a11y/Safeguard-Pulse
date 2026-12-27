import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "@/src/api";
import { getPartnerToken } from "@/src/session";

export type Account = { id: string; kind: "ambulance" | "hospital"; email: string; name: string; phone: string; vehicle_no?: string; licence_no?: string; amb_type?: string; equipment?: string[]; address?: string; lat?: number | null; lng?: number | null; facilities?: string[]; availability?: { doctor: boolean; surgeon: boolean; icu_beds: number; blood: Record<string, boolean> }; approval: "pending" | "approved" | "rejected"; reject_reason?: string; documents: { id: string; name: string; path: string }[]; duty?: string; busy_since?: string | null; stale_warned?: boolean; busy_reminded?: boolean; terms_version?: number; terms_latest?: number };

export function usePartnerToken() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => { void getPartnerToken().then((t) => setToken(t || null)); }, []);
  return token;
}

export function useMe(token: string | null | undefined) {
  return useQuery({ queryKey: ["partner-me", token], enabled: !!token, refetchInterval: 15000, queryFn: () => api<Account>("/accounts/me", { token }) });
}

export function useRefreshMe() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["partner-me"] });
}
