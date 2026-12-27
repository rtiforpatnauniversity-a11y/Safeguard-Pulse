import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";
import { Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, Vibration, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { startBackgroundDuty } from "@/src/bg-location";
import { CallCountdown } from "@/src/components/call-countdown";
import { LiveMap } from "@/src/components/live-map";
import { Banner, Btn, Card, Pill, Section } from "@/src/components/ui";
import type { Account } from "@/src/partner/use-partner";
import { makeStyles, useTheme } from "@/src/theme";
import type { Track } from "@/src/types";

type AmbIncident = Track & { phone: string; taken: boolean; mine: boolean; declined: boolean; injury_summary: string; distance_km?: number; eta_min?: number };
type Feed = { account: Account; active: AmbIncident | null; alerts: AmbIncident[] };
type HospitalOption = { id: string; name: string; address: string; distance_km: number | null };

const directions = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

export function AmbulanceHome({ me, token }: { me: Account; token: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [gps, setGps] = useState<"ok" | "denied" | "blocked" | "off">("off");
  const [background, setBackground] = useState(false);
  const [error, setError] = useState("");
  const [dial, setDial] = useState<{ phone: string; name: string } | null>(null);
  const [changeOpen, setChangeOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState("");
  const feed = useQuery({ queryKey: ["amb-feed"], refetchInterval: 3000, queryFn: () => api<Feed>("/amb/feed", { token }) });
  const hospitals = useQuery({ queryKey: ["amb-hospitals"], enabled: changeOpen, queryFn: () => api<HospitalOption[]>("/amb/hospitals", { token }) });
  const account = feed.data?.account ?? me;
  const active = feed.data?.active ?? null;
  const ringing = (feed.data?.alerts ?? []).filter((a) => !a.taken && !a.declined && a.status === "searching");

  // Duty is always ON: share foreground GPS every few seconds and start background tracking where the build allows it.
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    void (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      let status = perm.status;
      if (status !== "granted" && perm.canAskAgain) status = (await Location.requestForegroundPermissionsAsync()).status;
      if (status !== "granted") { const again = await Location.getForegroundPermissionsAsync(); setGps(again.canAskAgain ? "denied" : "blocked"); return; }
      setGps("ok");
      const send = (loc: Location.LocationObject) => void api("/amb/location", { method: "POST", token, body: { lat: loc.coords.latitude, lng: loc.coords.longitude }, retries: 0 }).catch(() => undefined);
      const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
      if (first) send(first);
      if (cancelled) return;
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 10000, distanceInterval: 0 }, send);
      setBackground(await startBackgroundDuty());
    })();
    return () => { cancelled = true; sub?.remove(); };
  }, [token]);

  // Loud alert: keep vibrating while an unanswered accident is waiting.
  useEffect(() => {
    if (Platform.OS === "web") return;
    if (ringing.length) Vibration.vibrate([0, 800, 400, 800], true);
    else Vibration.cancel();
    return () => Vibration.cancel();
  }, [ringing.length]);

  const act = async (path: string, body?: unknown) => {
    setError("");
    try { const res = await api<AmbIncident>(path, { method: "POST", token, body }); await qc.invalidateQueries({ queryKey: ["amb-feed"] }); return res; } catch (err) { setError(err instanceof Error ? err.message : "Failed"); await qc.invalidateQueries({ queryKey: ["amb-feed"] }); return null; }
  };
  const accept = async (incident: AmbIncident) => {
    setBusyId(incident.id);
    const res = await act(`/amb/incidents/${incident.id}/accept`);
    setBusyId("");
    if (res?.phone) setDial({ phone: res.phone, name: "the reporter" });
  };
  const setDuty = (duty: string) => void api("/amb/duty", { method: "POST", token, body: { duty } }).then(() => qc.invalidateQueries({ queryKey: ["amb-feed"] })).catch((err: Error) => setError(err.message));

  const markers = active ? [{ id: "scene", lat: active.lat, lng: active.lng, color: colors.error, label: "Victim" }, ...(account.lat != null && account.lng != null ? [{ id: "me", lat: account.lat, lng: account.lng, color: colors.brandPrimary, label: "You" }] : []), ...(active.hospital ? [{ id: "hosp", lat: active.hospital.lat as number, lng: active.hospital.lng as number, color: colors.info, label: active.hospital.name }] : [])] : [];
  const line: [number, number][] = active ? [...(account.lat != null && account.lng != null && active.status !== "picked_up" ? [[account.lat, account.lng] as [number, number]] : []), [active.lat, active.lng], ...(active.hospital ? [[active.hospital.lat as number, active.hospital.lng as number] as [number, number]] : [])] : [];

  return <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
    <Card testID="duty-card">
      <View style={styles.row}><Ionicons name="radio" size={22} color={account.duty === "available" ? colors.success : colors.warning} /><Text style={styles.duty}>{account.duty === "available" ? "On duty" : account.duty === "busy" ? "Busy" : "Breakdown"}</Text><Pill testID="gps-status" label={gps === "ok" ? (background ? "GPS · background" : "GPS on") : "GPS off"} tone={gps === "ok" ? "good" : "bad"} /></View>
      {account.duty === "available" ? <View style={styles.row}><Btn testID="duty-busy-button" label="Busy" icon="pause" tone="ghost" style={styles.flex} onPress={() => setDuty("busy")} /><Btn testID="duty-breakdown-button" label="Breakdown" icon="construct" tone="ghost" style={styles.flex} onPress={() => setDuty("breakdown")} /></View> : <>
        <Banner testID="resume-reminder" tone="warn" text={account.busy_reminded ? "You have been off for a while. Resume duty as soon as you can." : "You are not getting alerts. Resume when ready."} />
        <Btn testID="duty-resume-button" label="Resume duty" icon="play" tone="success" onPress={() => setDuty("available")} />
      </>}
      {gps !== "ok" ? <Btn testID="gps-settings-button" label={gps === "blocked" ? "Allow location in Settings" : "Allow location"} icon="settings" tone="danger" onPress={() => void (gps === "blocked" ? Linking.openSettings() : Location.requestForegroundPermissionsAsync())} /> : null}
      {account.stale_warned ? <Banner testID="stale-location-warning" tone="bad" text="Your location is older than 60 seconds. Keep the app open with GPS on, or you are unreachable." /> : null}
    </Card>
    {error ? <Banner testID="amb-error" tone="bad" text={error} /> : null}

    {active ? <Card testID="active-trip-card" style={styles.activeCard}>
      <Pill label={active.status.replace("_", " ")} tone="brand" />
      <Text style={styles.big}>{active.landmark || "Accident spot"} · {active.distance_km ?? "?"} km</Text>
      <Text style={styles.meta}>{active.injury_summary}</Text>
      <LiveMap testID="trip-map" data={{ markers, line }} height={240} />
      <View style={styles.row}>
        <Btn testID="route-victim-button" label="Route to victim" icon="navigate" style={styles.flex} onPress={() => void Linking.openURL(directions(active.lat, active.lng))} />
        {active.hospital ? <Btn testID="route-hospital-button" label="To hospital" icon="business" tone="dark" style={styles.flex} onPress={() => void Linking.openURL(directions(active.hospital?.lat as number, active.hospital?.lng as number))} /> : null}
      </View>
      <View style={styles.hospRow} testID="trip-hospital">
        <Ionicons name="business" size={22} color={colors.info} />
        <View style={styles.flex}><Text style={styles.hospName}>{active.hospital?.name ?? "Finding hospital…"}</Text>{active.hospital?.confirmed ? <Text style={styles.meta}>{active.hospital.phone} · {active.hospital.address}</Text> : <Pill testID="trip-hospital-not-confirmed" label="NOT CONFIRMED" tone="bad" />}</View>
        {active.hospital?.confirmed ? <Btn testID="call-trip-hospital" label="Call" icon="call" style={styles.callBtn} onPress={() => void Linking.openURL(`tel:${active.hospital?.phone}`)} /> : null}
      </View>
      {active.phone ? <Btn testID="call-reporter-button" label="Call reporter" icon="call" tone="ghost" onPress={() => void Linking.openURL(`tel:${active.phone}`)} /> : null}
      <View style={styles.row}>
        {active.status === "assigned" ? <Btn testID="stage-arrived" label="Arrived" icon="flag" tone="success" style={styles.flex} onPress={() => void act(`/amb/incidents/${active.id}/progress`, { stage: "arrived" })} /> : null}
        {active.status === "arrived" ? <Btn testID="stage-picked-up" label="Picked up" icon="person-add" tone="success" style={styles.flex} onPress={() => void act(`/amb/incidents/${active.id}/progress`, { stage: "picked_up" })} /> : null}
        {active.status === "picked_up" ? <Btn testID="stage-reached" label="Reached hospital" icon="checkmark-done" tone="success" style={styles.flex} onPress={() => void act(`/amb/incidents/${active.id}/progress`, { stage: "reached" })} /> : null}
      </View>
      <View style={styles.row}>
        <Btn testID="change-hospital-button" label="Change hospital" icon="swap-horizontal" tone="ghost" style={styles.flex} onPress={() => setChangeOpen(true)} />
        {active.status === "assigned" || active.status === "arrived" ? <Btn testID="cancel-trip-button" label="Cancel" icon="close" tone="ghost" style={styles.flex} onPress={() => void act(`/amb/incidents/${active.id}/cancel`)} /> : null}
      </View>
      <Text style={styles.rule}>Never delay pickup to ask for payment.</Text>
    </Card> : null}

    <Section title={`Accident alerts (${ringing.length})`} />
    {(feed.data?.alerts ?? []).length === 0 ? <Text testID="no-alerts" style={styles.meta}>No alerts right now. Stay on duty.</Text> : null}
    {(feed.data?.alerts ?? []).map((a) => <Card key={a.id} testID={`alert-${a.id}`} style={!a.taken && !a.declined ? styles.ring : undefined}>
      <View style={styles.row}><Pill label={a.taken ? "Taken" : a.declined ? "Declined" : "New accident"} tone={a.taken || a.declined ? "neutral" : "bad"} testID={`alert-status-${a.id}`} /><Text style={styles.meta}>{new Date(a.timeline[0]?.at ?? Date.now()).toLocaleTimeString()}</Text></View>
      <Text style={styles.big}>{a.distance_km ?? "?"} km away · ETA {a.eta_min ?? "?"} min</Text>
      <Text style={styles.meta}>{a.landmark || "GPS location"} · {a.injury_summary}</Text>
      {!a.taken && !a.declined && a.status === "searching" && !active ? <View style={styles.row}>
        <Btn testID={`accept-${a.id}`} label="Accept" icon="checkmark-circle" tone="success" big style={styles.flex} loading={busyId === a.id} onPress={() => void accept(a)} />
        <Btn testID={`decline-${a.id}`} label="Decline" tone="ghost" style={styles.declineBtn} onPress={() => void act(`/amb/incidents/${a.id}/decline`)} />
      </View> : null}
    </Card>)}

    <Modal visible={changeOpen} transparent animationType="slide" onRequestClose={() => setChangeOpen(false)}>
      <View style={styles.backdrop}><View testID="change-hospital-sheet" style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <Text style={styles.sheetTitle}>Change hospital</Text>
        <TextInput testID="change-hospital-reason" value={reason} onChangeText={setReason} placeholder="Medical reason (required)" placeholderTextColor={colors.muted} style={styles.input} />
        <ScrollView style={styles.list}>{(hospitals.data ?? []).map((h) => <Pressable key={h.id} testID={`pick-hospital-${h.id}`} disabled={reason.length < 3} onPress={() => { if (active) void act(`/amb/incidents/${active.id}/change-hospital`, { hospital_id: h.id, reason }).then(() => { setChangeOpen(false); setReason(""); }); }} style={[styles.option, reason.length < 3 && styles.optionDisabled]}><Text style={styles.hospName}>{h.name}</Text><Text style={styles.meta}>{h.distance_km ?? "?"} km · {h.address}</Text></Pressable>)}</ScrollView>
        <Btn testID="change-hospital-close" label="Close" tone="ghost" onPress={() => setChangeOpen(false)} />
      </View></View>
    </Modal>
    {dial ? <CallCountdown phone={dial.phone} name={dial.name} onDone={() => setDial(null)} /> : null}
  </ScrollView>;
}

const useStyles = makeStyles((c) => ({
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  duty: { flex: 1, fontSize: 20, fontWeight: "900", color: c.onSurface },
  activeCard: { borderColor: c.brandPrimary, borderWidth: 2 },
  big: { fontSize: 18, fontWeight: "800", color: c.onSurface },
  meta: { fontSize: 13, color: c.muted, lineHeight: 18 },
  hospRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  hospName: { fontSize: 15, fontWeight: "800", color: c.onSurface },
  callBtn: { minHeight: 44, paddingHorizontal: 14 },
  declineBtn: { minHeight: 64, paddingHorizontal: 14 },
  rule: { fontSize: 12, color: c.error, fontWeight: "700", textAlign: "center" },
  ring: { borderColor: c.error, borderWidth: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10, maxHeight: "80%" },
  sheetTitle: { fontSize: 20, fontWeight: "900", color: c.onSurface },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, fontSize: 16, color: c.onSurface, backgroundColor: c.surface },
  list: { maxHeight: 320 },
  option: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.divider, minHeight: 56 },
  optionDisabled: { opacity: 0.4 },
}));
