import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/src/api";
import { makeStyles } from "@/src/theme";

export type AdminProps = { token: string };

export function useAdmin<T>(token: string, path: string, refetchInterval?: number) {
  return useQuery({ queryKey: ["admin", path], refetchInterval, queryFn: () => api<T>(path, { token }) });
}

/** Mutating admin call that refreshes every admin query afterwards and surfaces errors. */
export function useAdminAction(token: string) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async <T,>(path: string, method: string, body?: unknown): Promise<T | null> => {
    setError(""); setBusy(true);
    try { const res = await api<T>(path, { method, token, body }); await qc.invalidateQueries({ queryKey: ["admin"] }); return res; } catch (err) { setError(err instanceof Error ? err.message : "Failed"); return null; } finally { setBusy(false); }
  };
  return { run, error, busy, setError };
}

export const useAdminStyles = makeStyles((c) => ({
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  flex: { flex: 1 },
  title: { fontSize: 16, fontWeight: "800", color: c.onSurface },
  meta: { fontSize: 13, color: c.muted, lineHeight: 18 },
  text: { fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 12, fontSize: 15, color: c.onSurface },
  area: { minHeight: 180, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: 12, fontSize: 14, color: c.onSurface, textAlignVertical: "top" },
  small: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { flexGrow: 1, flexBasis: "45%", backgroundColor: c.surfaceSecondary, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14 },
  metricValue: { fontSize: 28, fontWeight: "900", color: c.onSurface },
  metricLabel: { fontSize: 12, fontWeight: "700", color: c.muted, marginTop: 2 },
  label: { fontSize: 13, fontWeight: "700", color: c.onSurfaceSecondary },
  thumb: { width: 96, height: 96, borderRadius: 10, backgroundColor: c.surfaceTertiary },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "92%" },
  sheetContent: { padding: 16, gap: 12 },
  logLine: { fontSize: 12, color: c.onSurfaceTertiary, lineHeight: 18, borderBottomWidth: 1, borderBottomColor: c.divider, paddingVertical: 4 },
}));
