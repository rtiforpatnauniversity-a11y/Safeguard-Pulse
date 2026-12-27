import { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useAdmin, useAdminAction, useAdminStyles, type AdminProps } from "@/src/admin/common";
import { Chips } from "@/src/components/chips";
import { Banner, Btn, Card, Section, Toggle } from "@/src/components/ui";
import { useTheme } from "@/src/theme";

type TermsData = Record<string, { versions: { version: number; text: string; at: string; updated_by: string }[]; accepted: { name: string; email: string; version: number; at: string }[] }>;

export function AdminTerms({ token }: AdminProps) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const data = useAdmin<TermsData>(token, "/admin/terms");
  const { run, error } = useAdminAction(token);
  const [kind, setKind] = useState("public");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const current = data.data?.[kind];
  useEffect(() => { setText(current?.versions[0]?.text ?? ""); }, [current?.versions]);
  return <View style={styles.content}>
    <Chips testID="terms-kind" options={["public", "ambulance", "hospital"]} value={[kind]} onToggle={setKind} />
    <TextInput testID="terms-editor" value={text} onChangeText={setText} multiline style={styles.area} placeholderTextColor={colors.muted} />
    <Btn testID="terms-save" label="Publish new version" icon="save" onPress={() => void run(`/admin/terms/${kind}`, "POST", { text }).then((r) => r && setNote("Published. Partners must accept again."))} />
    {note ? <Text style={styles.meta}>{note}</Text> : null}
    {error ? <Banner tone="bad" text={error} /> : null}
    <Section title="Versions" />
    {(current?.versions ?? []).map((v) => <Text key={v.version} style={styles.logLine}>v{v.version} · {new Date(v.at).toLocaleString()} · {v.updated_by}</Text>)}
    {kind !== "public" ? <><Section title="Who accepted" />{(current?.accepted ?? []).map((a) => <Text key={a.email} style={styles.logLine}>{a.name} ({a.email}) · v{a.version ?? "–"} · {a.at ? new Date(a.at).toLocaleString() : "never"}</Text>)}</> : <Text style={styles.meta}>Public terms are a link and never block a report.</Text>}
  </View>;
}

type Settings = { radii_km: number[]; ambulance_wait_s: number; hospital_wait_s: number; hospitals_initial: number; stale_location_s: number; busy_reminder_min: number; photo_retention_days: number; numbers: { police: string; ambulance: string }; pilot_area: { name: string; lat: number; lng: number }; test_mode: boolean; drill_mode: boolean; api_keys: Record<string, string>; dlt_ids: Record<string, string> };

export function AdminSettings({ token }: AdminProps) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const data = useAdmin<Settings>(token, "/admin/settings");
  const { run, error, busy } = useAdminAction(token);
  const [s, setS] = useState<Settings | null>(null);
  const [radii, setRadii] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => { if (data.data && !s) { setS(data.data); setRadii(data.data.radii_km.join(", ")); } }, [data.data, s]);
  if (!s) return <View style={styles.content}><Text style={styles.meta}>Loading…</Text></View>;
  const num = (key: keyof Settings, label: string) => <View style={styles.row}><Text style={[styles.label, styles.flex]}>{label}</Text><TextInput testID={`setting-${key}`} value={String(s[key])} onChangeText={(v) => setS({ ...s, [key]: Number(v) || 0 })} keyboardType="number-pad" style={[styles.input, { width: 90 }]} placeholderTextColor={colors.muted} /></View>;
  const save = async (patch?: Partial<Settings>) => {
    const body = patch ?? { ...s, radii_km: radii.split(",").map((r) => Number(r.trim())).filter(Boolean) };
    const res = await run<Settings>("/admin/settings", "PATCH", body);
    if (res) { setS(res); setNote("Saved."); }
  };
  return <View style={styles.content}>
    <Card testID="mode-card">
      <Toggle testID="setting-test-mode" label="Test Mode (demo 3 hospitals + 5 ambulances, no real calls)" value={s.test_mode} onChange={(v) => void save({ test_mode: v })} />
      <Toggle testID="setting-drill-mode" label="Drill Mode (reports marked DRILL)" value={s.drill_mode} onChange={(v) => void save({ drill_mode: v })} />
    </Card>
    <Card testID="dispatch-settings">
      <Text style={styles.title}>Dispatch</Text>
      <View style={styles.row}><Text style={[styles.label, styles.flex]}>Radius steps km</Text><TextInput testID="setting-radii" value={radii} onChangeText={setRadii} style={[styles.input, { width: 140 }]} /></View>
      {num("ambulance_wait_s", "Ambulance wait (s)")}
      {num("hospital_wait_s", "Hospital wait (s)")}
      {num("hospitals_initial", "Hospitals alerted first")}
      {num("stale_location_s", "Location stale after (s)")}
      {num("busy_reminder_min", "Busy reminder (min)")}
      {num("photo_retention_days", "Delete photos after (days)")}
    </Card>
    <Card testID="numbers-settings">
      <Text style={styles.title}>Emergency numbers & pilot area</Text>
      <View style={styles.row}><TextInput testID="setting-police" value={s.numbers.police} onChangeText={(v) => setS({ ...s, numbers: { ...s.numbers, police: v } })} style={[styles.input, styles.flex]} /><TextInput testID="setting-ambulance" value={s.numbers.ambulance} onChangeText={(v) => setS({ ...s, numbers: { ...s.numbers, ambulance: v } })} style={[styles.input, styles.flex]} /></View>
      <TextInput testID="setting-pilot-name" value={s.pilot_area.name} onChangeText={(v) => setS({ ...s, pilot_area: { ...s.pilot_area, name: v } })} style={styles.input} />
      <View style={styles.row}><TextInput testID="setting-pilot-lat" value={String(s.pilot_area.lat)} onChangeText={(v) => setS({ ...s, pilot_area: { ...s.pilot_area, lat: Number(v) } })} style={[styles.input, styles.flex]} /><TextInput testID="setting-pilot-lng" value={String(s.pilot_area.lng)} onChangeText={(v) => setS({ ...s, pilot_area: { ...s.pilot_area, lng: Number(v) } })} style={[styles.input, styles.flex]} /></View>
    </Card>
    <Card testID="keys-settings">
      <Text style={styles.title}>API keys & DLT IDs</Text>
      <Text style={styles.meta}>Until real providers are connected, every push/SMS/email/call is logged as SIMULATED.</Text>
      {Object.keys(s.api_keys).map((k) => <View key={k} style={styles.row}><Text style={[styles.label, { width: 110 }]}>{k}</Text><TextInput testID={`setting-key-${k}`} value={s.api_keys[k]} onChangeText={(v) => setS({ ...s, api_keys: { ...s.api_keys, [k]: v } })} autoCapitalize="none" placeholder="not set" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} /></View>)}
      {Object.keys(s.dlt_ids).map((k) => <View key={k} style={styles.row}><Text style={[styles.label, { width: 110 }]}>{k}</Text><TextInput testID={`setting-dlt-${k}`} value={s.dlt_ids[k]} onChangeText={(v) => setS({ ...s, dlt_ids: { ...s.dlt_ids, [k]: v } })} autoCapitalize="none" placeholder="not set" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} /></View>)}
    </Card>
    {error ? <Banner tone="bad" text={error} /> : null}
    {note ? <Text testID="settings-saved" style={styles.meta}>{note}</Text> : null}
    <Btn testID="settings-save" label="Save settings" icon="save" loading={busy} onPress={() => void save()} />
  </View>;
}
