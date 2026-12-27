import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, View, Vibration } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { CallCountdown } from "@/src/components/call-countdown";
import { Chips } from "@/src/components/chips";
import { Banner, Btn, Card, Pill, Section, Toggle } from "@/src/components/ui";
import type { Account } from "@/src/partner/use-partner";
import { makeStyles } from "@/src/theme";
import type { Track } from "@/src/types";

type HospIncident = Track & { injury_summary: string; accepted_by_me: boolean; declined_by_me: boolean; assigned_to_me: boolean; distance_km: number; eta_min: number };
type Feed = { account: Account; alerts: HospIncident[]; incoming: HospIncident[] };
const BLOOD = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];

export function HospitalHome({ me, token }: { me: Account; token: string }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const feed = useQuery({ queryKey: ["hosp-feed"], refetchInterval: 3000, queryFn: () => api<Feed>("/hosp/feed", { token }) });
  const initial = me.availability ?? { doctor: true, surgeon: false, icu_beds: 0, blood: {} };
  const [doctor, setDoctor] = useState(initial.doctor);
  const [surgeon, setSurgeon] = useState(initial.surgeon);
  const [icu, setIcu] = useState(initial.icu_beds);
  const [blood, setBlood] = useState<string[]>(Object.entries(initial.blood).filter(([, v]) => v).map(([k]) => k));
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [dial, setDial] = useState<{ phone: string; name: string } | null>(null);
  const waiting = (feed.data?.alerts ?? []).filter((a) => !a.accepted_by_me && !a.declined_by_me);

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (waiting.length) Vibration.vibrate([0, 700, 500, 700], true);
    else Vibration.cancel();
    return () => Vibration.cancel();
  }, [waiting.length]);

  const save = async () => {
    setSaved(""); setError("");
    try { await api("/hosp/availability", { method: "PATCH", token, body: { doctor, surgeon, icu_beds: icu, blood: Object.fromEntries(BLOOD.map((b) => [b, blood.includes(b)])) } }); setSaved("Availability updated"); } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
  };
  const decide = async (incident: HospIncident, decision: "accept" | "decline") => {
    setError("");
    try {
      const res = await api<{ assigned_to_me: boolean; ambulance_phone: string }>(`/hosp/incidents/${incident.id}/${decision}`, { method: "POST", token });
      if (decision === "accept" && res.assigned_to_me && res.ambulance_phone) setDial({ phone: res.ambulance_phone, name: "the ambulance driver" });
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    await qc.invalidateQueries({ queryKey: ["hosp-feed"] });
  };

  const card = (a: HospIncident, incoming: boolean) => <Card key={a.id} testID={`${incoming ? "incoming" : "hosp-alert"}-${a.id}`} style={!incoming && !a.accepted_by_me && !a.declined_by_me ? styles.ring : undefined}>
    <View style={styles.row}><Pill label={incoming ? "Assigned to you" : a.accepted_by_me ? (a.assigned_to_me ? "Assigned to you" : "Accepted · not assigned") : a.declined_by_me ? "Declined" : "New patient alert"} tone={incoming || a.assigned_to_me ? "good" : a.accepted_by_me ? "brand" : a.declined_by_me ? "neutral" : "bad"} /><Text style={styles.meta}>{a.status.replace("_", " ")}</Text></View>
    <Text style={styles.big}>{a.injury_summary}</Text>
    <Text style={styles.meta}>Scene {a.distance_km} km · {a.landmark || "GPS location"} · patient ETA ~{a.eta_min} min</Text>
    {a.ambulance ? <View style={styles.row}><Text style={[styles.meta, styles.flex]}>Ambulance {a.ambulance.name} ({a.ambulance.vehicle_no})</Text><Btn testID={`call-amb-${a.id}`} label="Call" icon="call" style={styles.callBtn} onPress={() => void Linking.openURL(`tel:${a.ambulance?.phone}`)} /></View> : <Text style={styles.meta}>No ambulance accepted yet</Text>}
    {!incoming && !a.accepted_by_me && !a.declined_by_me ? <View style={styles.row}><Btn testID={`hosp-accept-${a.id}`} label="Accept patient" icon="checkmark-circle" tone="success" big style={styles.flex} onPress={() => void decide(a, "accept")} /><Btn testID={`hosp-decline-${a.id}`} label="Decline" tone="ghost" style={styles.declineBtn} onPress={() => void decide(a, "decline")} /></View> : null}
  </Card>;

  return <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
    {error ? <Banner testID="hosp-error" tone="bad" text={error} /> : null}
    <Section title={`Incoming patients (${feed.data?.incoming.length ?? 0})`} />
    {(feed.data?.incoming ?? []).map((a) => card(a, true))}
    <Section title={`Alerts (${waiting.length})`} />
    {(feed.data?.alerts ?? []).length === 0 ? <Text testID="hosp-no-alerts" style={styles.meta}>No alerts right now.</Text> : null}
    {(feed.data?.alerts ?? []).map((a) => card(a, false))}
    <Section title="Availability" />
    <Card testID="availability-card">
      <Toggle testID="avail-doctor" label="Doctor available" value={doctor} onChange={setDoctor} />
      <Toggle testID="avail-surgeon" label="Surgeon available" value={surgeon} onChange={setSurgeon} />
      <View style={styles.row}><Text style={[styles.label, styles.flex]}>ICU beds free</Text>
        <Pressable testID="icu-minus" onPress={() => setIcu((v) => Math.max(0, v - 1))} style={styles.step}><Text style={styles.stepText}>−</Text></Pressable>
        <Text testID="icu-count" style={styles.icu}>{icu}</Text>
        <Pressable testID="icu-plus" onPress={() => setIcu((v) => v + 1)} style={styles.step}><Text style={styles.stepText}>+</Text></Pressable>
      </View>
      <Text style={styles.label}>Blood available</Text>
      <Chips testID="blood" options={BLOOD} value={blood} onToggle={(b) => setBlood((list) => (list.includes(b) ? list.filter((x) => x !== b) : [...list, b]))} />
      <Btn testID="save-availability" label="Save availability" icon="save" onPress={() => void save()} />
      {saved ? <Text testID="availability-saved" style={styles.saved}>{saved}</Text> : null}
    </Card>
    <Text style={styles.rule}>Give first aid to every accident patient regardless of payment.</Text>
    {dial ? <CallCountdown phone={dial.phone} name={dial.name} onDone={() => setDial(null)} /> : null}
  </ScrollView>;
}

const useStyles = makeStyles((c) => ({
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  big: { fontSize: 17, fontWeight: "800", color: c.onSurface },
  meta: { fontSize: 13, color: c.muted, lineHeight: 18 },
  label: { fontSize: 15, fontWeight: "700", color: c.onSurfaceSecondary },
  callBtn: { minHeight: 44, paddingHorizontal: 14 },
  declineBtn: { minHeight: 64, paddingHorizontal: 14 },
  ring: { borderColor: c.error, borderWidth: 2 },
  step: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 22, fontWeight: "900", color: c.onSurface },
  icu: { minWidth: 36, textAlign: "center", fontSize: 20, fontWeight: "900", color: c.onSurface },
  saved: { color: c.success, fontWeight: "700" },
  rule: { fontSize: 12, color: c.error, fontWeight: "700", textAlign: "center" },
}));
