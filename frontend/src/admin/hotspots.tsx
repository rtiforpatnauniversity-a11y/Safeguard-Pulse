import { useState } from "react";
import { Text, View } from "react-native";
import { useAdmin, useAdminStyles, type AdminProps } from "@/src/admin/common";
import { Chips } from "@/src/components/chips";
import { LiveMap } from "@/src/components/live-map";
import { Btn, Card, Pill } from "@/src/components/ui";
import { useTheme } from "@/src/theme";

type Spot = { lat: number; lng: number; count: number; landmarks: string[]; avg_response_s: number | null; nearest_ambulance_km: number | null; needs_ambulance: boolean };
const RANGES: Record<string, number> = { "7 days": 7, "30 days": 30, "1 year": 365, All: 3650 };

/** Where accidents happen most: plan QR stickers and ambulance placement. */
export function AdminHotspots({ token, onSticker }: AdminProps & { onSticker: (spot: { lat: number; lng: number; place: string }) => void }) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const [range, setRange] = useState("30 days");
  const data = useAdmin<{ spots: Spot[]; total: number }>(token, `/admin/hotspots?days=${RANGES[range]}`);
  const spots = data.data?.spots ?? [];
  const max = spots[0]?.count ?? 1;
  const markers = spots.map((s, i) => ({ id: `spot-${i}`, lat: s.lat, lng: s.lng, color: s.count >= max * 0.66 ? colors.error : s.count >= max * 0.33 ? colors.warning : colors.brandPrimary, label: `${s.count}` })).reverse();
  return <View style={styles.content}>
    <Chips testID="hotspot-range" options={Object.keys(RANGES)} value={[range]} onToggle={setRange} />
    <Text style={styles.meta}>{data.data?.total ?? 0} accidents grouped into ~500 m spots. Red = most accidents. Drills and false reports are left out.</Text>
    <LiveMap testID="hotspot-map" data={{ markers }} height={360} />
    {spots.length === 0 && !data.isLoading ? <Text testID="no-hotspots" style={styles.meta}>No accidents in this period.</Text> : null}
    {spots.map((s, i) => <Card key={`${s.lat}-${s.lng}`} testID={`hotspot-${i}`}>
      <View style={styles.row}><Text style={[styles.title, styles.flex]}>#{i + 1} · {s.count} accident{s.count === 1 ? "" : "s"}</Text>{s.needs_ambulance ? <Pill label="Place ambulance" tone="bad" /> : <Pill label="Covered" tone="good" />}</View>
      <Text style={styles.meta}>{s.landmarks.join(" · ") || `${s.lat}, ${s.lng}`}</Text>
      <Text style={styles.meta}>Nearest ambulance {s.nearest_ambulance_km ?? "none"} km · avg response {s.avg_response_s != null ? `${s.avg_response_s}s` : "–"}</Text>
      <Btn testID={`hotspot-sticker-${i}`} label="Make QR sticker" icon="qr-code" tone="ghost" style={styles.small} onPress={() => onSticker({ lat: s.lat, lng: s.lng, place: s.landmarks[0] ?? `Hotspot ${i + 1}` })} />
    </Card>)}
  </View>;
}
