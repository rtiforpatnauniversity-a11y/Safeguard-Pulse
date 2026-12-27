import { useQuery } from "@tanstack/react-query";
import { api } from "@/src/api";

export type PublicConfig = { numbers: { police: string; ambulance: string }; test_mode: boolean; drill_mode: boolean; pilot_area: { name: string; lat: number; lng: number }; ads: { id: string; title: string; link: string }[] };

export function usePublicConfig() {
  return useQuery({ queryKey: ["public-config"], queryFn: () => api<PublicConfig>("/public/config"), staleTime: 60000 });
}
