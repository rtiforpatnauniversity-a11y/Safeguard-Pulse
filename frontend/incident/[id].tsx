import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, upload } from "@/src/api";
import { Header } from "@/src/components/header";
import { LiveMap } from "@/src/components/live-map";
import { Banner, Btn, Card, Pill, Section, Toggle } from "@/src/components/ui";
import { getDeviceId } from "@/src/session";
import type { Track } from "@/src/types";
import { LangToggle, useT, type TKey } from "@/src/i18n";
import { makeStyles, useTheme } from "@/src/theme";
import { usePublicConfig } from "@/src/public-config";

export default function IncidentScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const config = usePublicConfig();
  const { t: tr } = useT();
  const numbers = config.data?.numbers ?? { police: "112", ambulance: "108" };
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [askAnswer, setAskAnswer] = useState(fresh === "1");
  const [failed112, setFailed112] = useState(false);
  const [phone, setPhone] = useState("");
  const [injured, setInjured] = useState("");
  const [vitals, setVitals] = useState<{ conscious?: boolean; breathing?: boolean; bleeding?: boolean }>({});
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const left = useRef(false);

  useEffect(() => { void getDeviceId().then(setDeviceId); }, []);
  // When the reporter returns from the dialer, ask whether 112 answered.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") left.current = true;
      if (state === "active" && left.current) { left.current = false; setAskAnswer(true); }
    });
    return () => sub.remove();
  }, []);

  const track = useQuery({ queryKey: ["track", id, deviceId], enabled: !!deviceId, refetchInterval: 4000, queryFn: () => api<Track>(`/incidents/${id}/track?device_id=${deviceId}`) });
  const t = track.data;

  const answer112 = async (answered: boolean) => {
    setAskAnswer(false); setFailed112(!answered);
    await api(`/incidents/${id}/call112`, { method: "POST", body: { device_id: deviceId, answered } }).catch(() => undefined);
    void queryClient.invalidateQueries({ queryKey: ["track", id] });
  };

  const saveDetails = async () => {
    setSaving(true); setNote("");
    try {
      await api(`/incidents/${id}/details`, { method: "PATCH", body: { device_id: deviceId, phone: phone || null, injured: injured ? Number(injured) : null, ...vitals } });
      setNote(tr("details_shared"));
      void track.refetch();
    } catch (err) { setNote(err instanceof Error ? err.message : "Could not save"); } finally { setSaving(false); }
  };

  const addPhoto = async (camera: boolean) => {
    setNote("");
    if (camera) {
      const perm = await ImagePicker.getCameraPermissionsAsync();
      if (perm.status !== "granted") {
        if (!perm.canAskAgain) { setCameraBlocked(true); return; }
        const asked = await ImagePicker.requestCameraPermissionsAsync();
        if (asked.status !== "granted") { setCameraBlocked(!asked.canAskAgain); setNote(tr("camera_denied")); return; }
      }
    }
    const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (result.canceled || !deviceId) return;
    setPhotoBusy(true);
    try {
      const asset = result.assets[0];
      await upload(`/incidents/${id}/photo`, { uri: asset.uri, name: asset.fileName || "accident.jpg", mimeType: asset.mimeType || "image/jpeg" }, { fields: { device_id: deviceId } });
      setNote(tr("photo_shared"));
      void track.refetch();
    } catch (err) { setNote(err instanceof Error ? err.message : "Upload failed"); } finally { setPhotoBusy(false); }
  };

  const markers = t ? [{ id: "scene", lat: t.lat, lng: t.lng, color: colors.error, label: "Accident" }, ...(t.ambulance?.lat != null && t.ambulance.lng != null ? [{ id: "amb", lat: t.ambulance.lat, lng: t.ambulance.lng, color: colors.brandPrimary, label: "Ambulance" }] : []), ...(t.hospital?.lat != null && t.hospital.lng != null ? [{ id: "hosp", lat: t.hospital.lat, lng: t.hospital.lng, color: colors.info, label: t.hospital.name }] : [])] : [];
  const line: [number, number][] = t?.ambulance?.lat != null && t.ambulance.lng != null ? [[t.ambulance.lat, t.ambulance.lng], [t.lat, t.lng], ...(t.hospital ? [[t.hospital.lat as number, t.hospital.lng as number] as [number, number]] : [])] : [];
  const smsBody = t ? encodeURIComponent(`ACCIDENT ${t.landmark || ""} https://maps.google.com/?q=${t.lat.toFixed(5)},${t.lng.toFixed(5)}`) : "";

  return <View style={styles.screen}>
    <Header title={tr("your_report")} testID="incident-header" right={<View style={styles.row}><LangToggle /><Btn testID="incident-home-button" label="" icon="home" tone="ghost" style={styles.homeBtn} onPress={() => router.replace("/")} /></View>} />
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      {!t ? <View style={styles.state}>{track.isError ? <><Banner tone="bad" text={tr("weak")} /><Btn testID="sms-fallback" label={tr("sms_location")} icon="chatbox" tone="ghost" onPress={() => void Linking.openURL(`sms:${numbers.police}`)} /></> : <ActivityIndicator size="large" color={colors.brandPrimary} />}</View> : <>
        {askAnswer ? <Card testID="did-112-answer-card" style={styles.askCard}>
          <Text style={styles.askTitle}>{tr("did_answer", { n: numbers.police })}</Text>
          <View style={styles.row}><Btn testID="112-answered-yes" label={tr("yes")} icon="checkmark" tone="success" style={styles.flex} onPress={() => void answer112(true)} /><Btn testID="112-answered-no" label={tr("no_answer")} icon="close" tone="danger" style={styles.flex} onPress={() => void answer112(false)} /></View>
        </Card> : null}
        {failed112 || t.call112 === "no" ? <Card testID="call-112-failed-card">
          <Text style={styles.askTitle}>{tr("try_other")}</Text>
          <View style={styles.row}><Btn testID="retry-112" label={tr("retry", { n: numbers.police })} icon="refresh" tone="dark" style={styles.flex} onPress={() => void Linking.openURL(`tel:${numbers.police}`)} /><Btn testID="call-108-fallback" label={tr("call", { n: numbers.ambulance })} icon="medical" style={styles.flex} onPress={() => void Linking.openURL(`tel:${numbers.ambulance}`)} /></View>
          <Btn testID="sms-location-fallback" label={tr("sms_short")} icon="chatbox" tone="ghost" onPress={() => void Linking.openURL(`sms:${numbers.police}?body=${smsBody}`)} />
        </Card> : null}
        {t.call112 == null && !askAnswer ? <Btn testID="ask-112-again" label={tr("ask_again", { n: numbers.police })} tone="ghost" icon="help-circle" onPress={() => setAskAnswer(true)} /> : null}

        <Card testID="incident-status-card">
          <View style={styles.row}><Pill testID="incident-status-pill" label={tr(`st_${t.status}` as TKey) || t.status} tone={t.status === "searching" ? "warn" : "good"} />{t.drill ? <Pill label="DRILL" tone="warn" /> : null}</View>
          {t.status === "searching" ? <Text testID="searching-text" style={styles.big}>{tr("searching", { c: t.alerted_ambulances })}</Text> : null}
          {t.warnings.includes("no_ambulance_yet") && t.status === "searching" ? <Banner testID="no-ambulance-warning" tone="bad" text={tr("no_amb", { n: numbers.ambulance })} /> : null}
          {t.ambulance ? <View style={styles.person} testID="ambulance-info">
            <Ionicons name="car" size={28} color={colors.brandPrimary} />
            <View style={styles.flex}><Text style={styles.personName}>{t.ambulance.name}</Text><Text style={styles.personMeta}>{t.ambulance.vehicle_no} · {t.ambulance.distance_km ?? "?"} km · {tr("eta", { m: t.ambulance.eta_min ?? "?" })}</Text></View>
            <Btn testID="call-ambulance-button" label={tr("call_short")} icon="call" style={styles.callBtn} onPress={() => void Linking.openURL(`tel:${t.ambulance?.phone}`)} />
          </View> : null}
          <View style={styles.person} testID="hospital-info">
            <Ionicons name="business" size={28} color={colors.info} />
            <View style={styles.flex}><Text style={styles.personName}>{t.hospital?.name ?? tr("hospital")}</Text>{t.hospital?.confirmed ? <Pill testID="hospital-confirmed" label={tr("confirmed")} tone="good" /> : <Pill testID="hospital-not-confirmed" label={tr("not_confirmed")} tone="bad" />}</View>
            {t.hospital?.confirmed ? <Btn testID="call-hospital-button" label={tr("call_short")} icon="call" style={styles.callBtn} onPress={() => void Linking.openURL(`tel:${t.hospital?.phone}`)} /> : null}
          </View>
        </Card>
        <LiveMap testID="incident-map" data={{ markers, line }} height={260} />

        <Section title={tr("help")} />
        <Card testID="details-card">
          <TextInput testID="reporter-phone-input" value={phone} onChangeText={setPhone} placeholder={t.has_phone ? tr("phone_saved") : tr("phone")} keyboardType="phone-pad" placeholderTextColor={colors.muted} style={styles.input} />
          <TextInput testID="injured-count-input" value={injured} onChangeText={setInjured} placeholder={t.injured != null ? tr("injured_n", { c: t.injured }) : tr("injured")} keyboardType="number-pad" placeholderTextColor={colors.muted} style={styles.input} />
          <Toggle yes={tr("yes")} no={tr("no")} testID="conscious" label={tr("conscious")} value={vitals.conscious ?? t.conscious} onChange={(v) => setVitals((s) => ({ ...s, conscious: v }))} />
          <Toggle yes={tr("yes")} no={tr("no")} testID="breathing" label={tr("breathing")} value={vitals.breathing ?? t.breathing} onChange={(v) => setVitals((s) => ({ ...s, breathing: v }))} />
          <Toggle yes={tr("yes")} no={tr("no")} testID="bleeding" label={tr("bleeding")} value={vitals.bleeding ?? t.bleeding} onChange={(v) => setVitals((s) => ({ ...s, bleeding: v }))} />
          <Btn testID="save-details-button" label={tr("share")} icon="send" loading={saving} onPress={() => void saveDetails()} />
          <View style={styles.row}><Btn testID="photo-camera-button" label={tr("camera")} icon="camera" tone="ghost" style={styles.flex} loading={photoBusy} onPress={() => void addPhoto(true)} /><Btn testID="photo-gallery-button" label={tr("gallery")} icon="images" tone="ghost" style={styles.flex} onPress={() => void addPhoto(false)} /></View>
          <Text style={styles.personMeta}>{tr("photos", { c: t.photo_count })}</Text>
          {cameraBlocked ? <Btn testID="camera-settings-button" label={tr("camera_settings")} icon="settings" tone="ghost" onPress={() => void Linking.openSettings()} /> : null}
          {note ? <Text testID="details-note" style={styles.note}>{note}</Text> : null}
        </Card>
        <Btn testID="open-first-aid" label={tr("first_aid_steps")} icon="bandage" tone="ghost" onPress={() => router.push("/first-aid")} />
        <Banner tone="good" icon="shield-checkmark" text={tr("samaritan_short")} />
        <Section title={tr("timeline")} />
        <Card testID="timeline-card">{t.timeline.slice().reverse().map((item) => <Text key={item.at + item.text} style={styles.timeline}>{new Date(item.at).toLocaleTimeString()} · {item.text}</Text>)}</Card>
      </>}
    </KeyboardAwareScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: 20, gap: 14 },
  state: { paddingVertical: 40, gap: 12, alignItems: "stretch" },
  askCard: { borderColor: c.brandPrimary, borderWidth: 2 },
  askTitle: { fontSize: 20, fontWeight: "900", color: c.onSurface },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  flex: { flex: 1 },
  big: { fontSize: 17, fontWeight: "700", color: c.onSurfaceSecondary, lineHeight: 23 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  personName: { fontSize: 16, fontWeight: "800", color: c.onSurface },
  personMeta: { fontSize: 13, color: c.muted, marginTop: 2 },
  callBtn: { minHeight: 44, paddingHorizontal: 14 },
  homeBtn: { minHeight: 44, width: 44, paddingHorizontal: 0 },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: 14, fontSize: 16, color: c.onSurface },
  note: { color: c.brandSecondary, fontWeight: "700" },
  timeline: { fontSize: 13, color: c.onSurfaceTertiary, lineHeight: 19 },
}));
