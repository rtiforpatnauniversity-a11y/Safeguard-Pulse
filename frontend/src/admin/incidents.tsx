import { Image } from "expo-image";
import { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fileUrl } from "@/src/api";
import { useAdmin, useAdminAction, useAdminStyles, type AdminProps } from "@/src/admin/common";
import { LiveMap } from "@/src/components/live-map";
import { Banner, Btn, Card, Pill, Section } from "@/src/components/ui";
import { useTheme } from "@/src/theme";
import { STATUS_TEXT, type Track } from "@/src/types";

type AdminIncident = Track & { phone: string; device_id: string };
type Detail = AdminIncident & { photos: { path: string; id: string }[]; injury_summary: string; alerted_hospitals: { id: string; name: string; phone: string; accepted: boolean }[]; alerted_ambulance_list: { id: string; name: string; phone: string; declined: boolean }[] };
type Live = { ambulances: { id: string; name: string; lat: number; lng: number; reachable: boolean; duty: string; phone: string }[]; hospitals: { id: string; name: string; lat: number; lng: number; phone: string }[]; incidents: { id: string; lat: number; lng: number; status: string }[]; center: { lat: number; lng: number } };

export function AdminLiveMap({ token }: AdminProps) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const live = useAdmin<Live>(token, "/admin/live", 5000);
  const d = live.data;
  const markers = d ? [...d.incidents.map((i) => ({ id: i.id, lat: i.lat, lng: i.lng, color: colors.error, label: `Accident · ${i.status}` })), ...d.ambulances.map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, color: a.reachable && a.duty === "available" ? colors.brandPrimary : colors.muted, label: a.name })), ...d.hospitals.map((h) => ({ id: h.id, lat: h.lat, lng: h.lng, color: colors.info, label: h.name }))] : [];
  return <View style={styles.content}>
    <View style={styles.row}><Pill label={`${d?.incidents.length ?? 0} accidents`} tone="bad" /><Pill label={`${d?.ambulances.length ?? 0} ambulances`} tone="brand" /><Pill label={`${d?.hospitals.length ?? 0} hospitals`} tone="neutral" /></View>
    <LiveMap testID="admin-live-map" data={{ markers, center: d?.center }} height={460} />
    <Text style={styles.meta}>Grey ambulances are busy or unreachable (location older than 60s).</Text>
    {(d?.ambulances ?? []).filter((a) => !a.reachable).map((a) => <Card key={a.id}><View style={styles.row}><Text style={[styles.title, styles.flex]}>{a.name}</Text><Pill label="unreachable" tone="bad" /><Btn label="Call" icon="call" tone="ghost" style={styles.small} onPress={() => void Linking.openURL(`tel:${a.phone}`)} /></View></Card>)}
  </View>;
}

function IncidentDetail({ id, token, onClose, all }: { id: string; token: string; onClose: () => void; all: AdminIncident[] }) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const detail = useAdmin<Detail>(token, `/admin/incidents/${id}`, 4000);
  const live = useAdmin<Live>(token, "/admin/live");
  const { run, error } = useAdminAction(token);
  const [note, setNote] = useState("");
  const d = detail.data;
  const act = (action: string, target_id?: string) => void run(`/admin/incidents/${id}/action`, "POST", { action, target_id, note });
  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.backdrop}><View style={[styles.sheet, { paddingBottom: insets.bottom }]} testID="incident-detail-sheet">
      <ScrollView contentContainerStyle={styles.sheetContent}>
        <View style={styles.row}><Text style={[styles.title, styles.flex]}>Incident {id.slice(-6)}</Text><Btn testID="incident-detail-close" label="Close" tone="ghost" style={styles.small} onPress={onClose} /></View>
        {!d ? <Text style={styles.meta}>Loading…</Text> : <>
          <View style={styles.row}><Pill label={STATUS_TEXT[d.status] ?? d.status} tone={d.status === "searching" ? "warn" : "good"} />{d.drill ? <Pill label="DRILL" tone="warn" /> : null}<Pill label={`112: ${d.call112 ?? "unknown"}`} /></View>
          <Text style={styles.text}>{d.landmark || "GPS"} · {d.lat.toFixed(5)}, {d.lng.toFixed(5)} · {d.injury_summary}</Text>
          {d.phone ? <Btn testID="call-reporter-admin" label={`Call reporter ${d.phone}`} icon="call" tone="ghost" onPress={() => void Linking.openURL(`tel:${d.phone}`)} /> : <Text style={styles.meta}>Reporter gave no phone</Text>}
          <ScrollView horizontal contentContainerStyle={styles.row}>{d.photos.map((p) => <Pressable key={p.id} onPress={() => void Linking.openURL(fileUrl(p.path, token))}><Image source={{ uri: fileUrl(p.path, token) }} style={styles.thumb} contentFit="cover" /></Pressable>)}{d.photos.length === 0 ? <Text style={styles.meta}>No photos</Text> : null}</ScrollView>
          <Section title="Ambulances alerted" />
          {d.alerted_ambulance_list.map((a) => <View key={a.id} style={styles.row}><Text style={[styles.text, styles.flex]}>{a.name}{a.declined ? " (declined)" : ""}{d.ambulance?.name === a.name ? " ✓ assigned" : ""}</Text><Btn label="Call" icon="call" tone="ghost" style={styles.small} onPress={() => void Linking.openURL(`tel:${a.phone}`)} /></View>)}
          <Section title="Hospitals alerted" />
          {d.alerted_hospitals.map((h) => <View key={h.id} style={styles.row}><Text style={[styles.text, styles.flex]}>{h.name}{h.accepted ? " (accepted)" : ""}</Text><Btn label="Call" icon="call" tone="ghost" style={styles.small} onPress={() => void Linking.openURL(`tel:${h.phone}`)} /></View>)}
          <Section title="Actions" />
          <TextInput testID="incident-action-note" value={note} onChangeText={setNote} placeholder="Note (optional)" placeholderTextColor={colors.muted} style={styles.input} />
          <Text style={styles.label}>Assign another ambulance</Text>
          <ScrollView horizontal contentContainerStyle={styles.row}>{(live.data?.ambulances ?? []).map((a) => <Btn key={a.id} testID={`assign-amb-${a.id}`} label={a.name} tone="ghost" style={styles.small} onPress={() => act("assign_ambulance", a.id)} />)}</ScrollView>
          <Text style={styles.label}>Assign another hospital</Text>
          <ScrollView horizontal contentContainerStyle={styles.row}>{(live.data?.hospitals ?? []).map((h) => <Btn key={h.id} testID={`assign-hosp-${h.id}`} label={h.name} tone="ghost" style={styles.small} onPress={() => act("assign_hospital", h.id)} />)}</ScrollView>
          <Text style={styles.label}>Merge as duplicate of</Text>
          <ScrollView horizontal contentContainerStyle={styles.row}>{all.filter((i) => i.id !== id && !["merged", "false", "closed"].includes(i.status)).map((i) => <Btn key={i.id} testID={`merge-into-${i.id}`} label={`${i.id.slice(-6)} · ${i.landmark || "GPS"}`} tone="ghost" style={styles.small} onPress={() => act("merge", i.id)} />)}</ScrollView>
          <View style={styles.row}>
            <Btn testID="incident-close" label="Close" icon="checkmark-done" tone="success" style={styles.flex} onPress={() => act("close")} />
            <Btn testID="incident-mark-false" label="Mark false" icon="ban" tone="warning" style={styles.flex} onPress={() => act("mark_false")} />
          </View>
          <Btn testID="incident-block-reporter" label="Block this reporter" icon="hand-left" tone="danger" onPress={() => act("block_reporter")} />
          {error ? <Banner tone="bad" text={error} /> : null}
          <Section title="Timeline" />
          {d.timeline.map((t) => <Text key={t.at + t.text} style={styles.logLine}>{new Date(t.at).toLocaleTimeString()} · {t.text}</Text>)}
        </>}
      </ScrollView>
    </View></View>
  </Modal>;
}

export function AdminIncidents({ token }: AdminProps) {
  const styles = useAdminStyles();
  const list = useAdmin<AdminIncident[]>(token, "/admin/incidents", 4000);
  const [open, setOpen] = useState<string | null>(null);
  return <View style={styles.content}>
    {(list.data ?? []).length === 0 ? <Text style={styles.meta}>No incidents yet.</Text> : null}
    {(list.data ?? []).map((i) => <Pressable key={i.id} testID={`admin-incident-${i.id}`} onPress={() => setOpen(i.id)}><Card>
      <View style={styles.row}><Text style={[styles.title, styles.flex]}>{i.landmark || `${i.lat.toFixed(4)}, ${i.lng.toFixed(4)}`}</Text><Pill label={i.status} tone={i.status === "searching" ? "bad" : ["closed", "reached"].includes(i.status) ? "good" : "brand"} /></View>
      <Text style={styles.meta}>{new Date(i.timeline[0]?.at ?? Date.now()).toLocaleString()} · {i.ambulance?.name ?? "no ambulance"} · {i.hospital?.name ?? "no hospital"}{i.hospital && !i.hospital.confirmed ? " (NOT CONFIRMED)" : ""}</Text>
    </Card></Pressable>)}
    {open ? <IncidentDetail id={open} token={token} all={list.data ?? []} onClose={() => setOpen(null)} /> : null}
  </View>;
}
