import { Image } from "expo-image";
import { useState } from "react";
import { Linking, Platform, Text, TextInput, View } from "react-native";
import { API_URL } from "@/src/api";
import { useAdmin, useAdminAction, useAdminStyles, type AdminProps } from "@/src/admin/common";
import { Chips } from "@/src/components/chips";
import { Banner, Btn, Card, Pill, Section } from "@/src/components/ui";
import type { FirstAidItem } from "@/app/first-aid";
import { useTheme } from "@/src/theme";

const TABS = ["QR stickers", "Volunteers", "First aid", "Export", "Action log", "Messages"];

type Sticker = { lat: number; lng: number; place: string } | null;

function QrStickers({ sticker }: { sticker: Sticker }) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const [place, setPlace] = useState(sticker?.place ?? "");
  const [lat, setLat] = useState(sticker ? String(sticker.lat) : "");
  const [lng, setLng] = useState(sticker ? String(sticker.lng) : "");
  const publicUrl = API_URL || "https://rescue.link";
  const target = `${publicUrl}/report?lat=${lat}&lng=${lng}&place=${encodeURIComponent(place)}`;
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=480x480&data=${encodeURIComponent(target)}`;
  const ready = place && lat && lng;
  return <Card testID="qr-card">
    <Text style={styles.meta}>Make a printable sticker for a road spot. Scanning opens the report screen.</Text>
    <TextInput testID="qr-place" value={place} onChangeText={setPlace} placeholder="Place name, e.g. NH48 km 21" placeholderTextColor={colors.muted} style={styles.input} />
    <View style={styles.row}><TextInput testID="qr-lat" value={lat} onChangeText={setLat} placeholder="Latitude" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} /><TextInput testID="qr-lng" value={lng} onChangeText={setLng} placeholder="Longitude" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} /></View>
    {ready ? <View style={{ alignItems: "center", gap: 6 }} testID="qr-preview">
      <Text style={styles.title}>ACCIDENT? SCAN · CALL 112</Text>
      <Image source={{ uri: qr }} style={{ width: 220, height: 220 }} />
      <Text style={styles.meta}>{place}</Text>
      <Btn testID="qr-print" label={Platform.OS === "web" ? "Print" : "Open printable image"} icon="print" onPress={() => (Platform.OS === "web" ? (globalThis as { print?: () => void }).print?.() : void Linking.openURL(qr))} />
    </View> : null}
  </Card>;
}

function Volunteers({ token }: AdminProps) {
  const styles = useAdminStyles();
  const list = useAdmin<{ id: string; name: string; phone: string; skills: string; approved: boolean }[]>(token, "/admin/volunteers");
  const { run } = useAdminAction(token);
  return <>{(list.data ?? []).length === 0 ? <Text style={styles.meta}>No volunteers yet.</Text> : null}{(list.data ?? []).map((v) => <Card key={v.id} testID={`volunteer-${v.id}`}>
    <View style={styles.row}><Text style={[styles.title, styles.flex]}>{v.name}</Text><Pill label={v.approved ? "approved" : "pending"} tone={v.approved ? "good" : "warn"} /></View>
    <Text style={styles.meta}>{v.phone} · {v.skills || "no training listed"}</Text>
    <Btn testID={`volunteer-toggle-${v.id}`} label={v.approved ? "Revoke" : "Approve"} tone={v.approved ? "ghost" : "success"} style={styles.small} onPress={() => void run(`/admin/volunteers/${v.id}?approved=${!v.approved}`, "PATCH")} />
  </Card>)}</>;
}

function FirstAidEditor({ token }: AdminProps) {
  const styles = useAdminStyles();
  const list = useAdmin<FirstAidItem[]>(token, "/first-aid");
  const [open, setOpen] = useState<string | null>(null);
  return <>{(list.data ?? []).map((item) => <Card key={item.id} testID={`fa-edit-${item.id}`}>
    <View style={styles.row}><Text style={[styles.title, styles.flex]}>{item.title_en} / {item.title_hi}</Text><Btn label={open === item.id ? "Close" : "Edit"} tone="ghost" style={styles.small} onPress={() => setOpen(open === item.id ? null : item.id)} testID={`fa-open-${item.id}`} /></View>
    {open === item.id ? <FirstAidForm token={token} item={item} /> : null}
  </Card>)}</>;
}

function FirstAidForm({ token, item }: { token: string; item: FirstAidItem }) {
  const styles = useAdminStyles();
  const { run, error } = useAdminAction(token);
  const [f, setF] = useState({ title_en: item.title_en, title_hi: item.title_hi, steps_en: item.steps_en.join("\n"), steps_hi: item.steps_hi.join("\n") });
  const [note, setNote] = useState("");
  return <>
    <TextInput testID="fa-title-en" value={f.title_en} onChangeText={(v) => setF({ ...f, title_en: v })} style={styles.input} />
    <TextInput testID="fa-steps-en" value={f.steps_en} onChangeText={(v) => setF({ ...f, steps_en: v })} multiline style={styles.area} />
    <TextInput testID="fa-title-hi" value={f.title_hi} onChangeText={(v) => setF({ ...f, title_hi: v })} style={styles.input} />
    <TextInput testID="fa-steps-hi" value={f.steps_hi} onChangeText={(v) => setF({ ...f, steps_hi: v })} multiline style={styles.area} />
    <Btn testID="fa-save" label="Save" icon="save" onPress={() => void run(`/admin/first-aid/${item.id}`, "PUT", { icon: item.icon, title_en: f.title_en, title_hi: f.title_hi, steps_en: f.steps_en.split("\n").filter(Boolean), steps_hi: f.steps_hi.split("\n").filter(Boolean) }).then((r) => r && setNote("Saved"))} />
    {note ? <Text style={styles.meta}>{note}</Text> : null}
    {error ? <Banner tone="bad" text={error} /> : null}
  </>;
}

function Logs({ token, kind }: AdminProps & { kind: "actions" | "notifications" }) {
  const styles = useAdminStyles();
  const logs = useAdmin<{ actions: { id: string; at: string; actor: string; action: string; detail: string }[]; notifications: { id: string; at: string; channel: string; to: string; message: string; status: string }[] }>(token, "/admin/logs", 6000);
  if (kind === "actions") return <Card testID="action-log">{(logs.data?.actions ?? []).map((l) => <Text key={l.id} style={styles.logLine}>{new Date(l.at).toLocaleString()} · {l.actor} · {l.action} {l.detail}</Text>)}</Card>;
  return <Card testID="notification-log">{(logs.data?.notifications ?? []).map((n) => <Text key={n.id} style={styles.logLine}>{new Date(n.at).toLocaleTimeString()} · [{n.status}] {n.channel.toUpperCase()} → {n.to}: {n.message}</Text>)}</Card>;
}

export function AdminExtras({ token, sticker = null }: AdminProps & { sticker?: Sticker }) {
  const styles = useAdminStyles();
  const [tab, setTab] = useState(TABS[0]);
  return <View style={styles.content}>
    <Chips testID="extras-tab" options={TABS} value={[tab]} onToggle={setTab} />
    {tab === "QR stickers" ? <QrStickers key={sticker ? `${sticker.lat}-${sticker.lng}` : "blank"} sticker={sticker} /> : null}
    {tab === "Volunteers" ? <><Banner tone="info" text="Volunteers never replace ambulances." /><Volunteers token={token} /></> : null}
    {tab === "First aid" ? <><Banner tone="warn" text="Shown to the public as 'awaiting doctor approval'." /><FirstAidEditor token={token} /></> : null}
    {tab === "Export" ? <Card><Section title="Export reports" /><Text style={styles.meta}>Download every incident as a CSV spreadsheet.</Text><Btn testID="export-csv" label="Download CSV" icon="download" onPress={() => void Linking.openURL(`${API_URL}/api/admin/export.csv?token=${encodeURIComponent(token)}`)} /></Card> : null}
    {tab === "Action log" ? <Logs token={token} kind="actions" /> : null}
    {tab === "Messages" ? <Logs token={token} kind="notifications" /> : null}
  </View>;
}
