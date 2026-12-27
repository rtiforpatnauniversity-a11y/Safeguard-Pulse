import * as Location from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Header } from "@/src/components/header";
import { LiveMap } from "@/src/components/live-map";
import { Banner, Btn, Card } from "@/src/components/ui";
import { getDeviceId, lastIncidentKey } from "@/src/session";
import { storage } from "@/src/utils/storage";
import { makeStyles, useTheme } from "@/src/theme";
import { usePublicConfig } from "@/src/public-config";
import { LangToggle, useT } from "@/src/i18n";

type Phase = "locating" | "sending" | "manual" | "error";

async function getFix(): Promise<{ coords: { latitude: number; longitude: number } } | "blocked" | null> {
  const perm = await Location.getForegroundPermissionsAsync();
  let status = perm.status;
  if (status !== "granted") {
    if (!perm.canAskAgain) return "blocked";
    status = (await Location.requestForegroundPermissionsAsync()).status;
  }
  if (status !== "granted") return "blocked";
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 12000));
  const fix = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), timeout]).catch(() => null);
  return fix ?? (await Location.getLastKnownPositionAsync().catch(() => null));
}

export default function ReportScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const config = usePublicConfig();
  const { t } = useT();
  // QR road stickers carry the spot: ?lat=..&lng=..&place=..
  const sticker = useLocalSearchParams<{ lat?: string; lng?: string; place?: string }>();
  const [phase, setPhase] = useState<Phase>("locating");
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [landmark, setLandmark] = useState(sticker.place ?? "");
  const started = useRef(false);
  const police = config.data?.numbers.police ?? "112";

  const send = async (lat: number, lng: number, gpsOk: boolean) => {
    setPhase("sending"); setError("");
    try {
      const device_id = await getDeviceId();
      const incident = await api<{ id: string }>("/incidents", { method: "POST", body: { device_id, lat, lng, landmark, gps_ok: gpsOk }, retries: 3 });
      await storage.setItem(lastIncidentKey, incident.id);
      router.replace(`/incident/${incident.id}?fresh=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send");
      setPhase("error");
      if (!pin) setPin({ lat, lng });
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Step 1: the dialer opens with 112 right away; location capture and alerts run in parallel, never waiting on the call.
    void Linking.openURL(`tel:${police}`).catch(() => undefined);
    void (async () => {
      const sLat = Number(sticker.lat), sLng = Number(sticker.lng);
      if (sticker.lat && sticker.lng && !Number.isNaN(sLat) && !Number.isNaN(sLng)) { await send(sLat, sLng, false); return; }
      const fix = await getFix();
      if (fix && fix !== "blocked") { await send(fix.coords.latitude, fix.coords.longitude, true); return; }
      setBlocked(fix === "blocked");
      setPhase("manual");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === "manual" && !pin && config.data) setPin({ lat: config.data.pilot_area.lat, lng: config.data.pilot_area.lng });
  }, [phase, pin, config.data]);

  const smsBody = encodeURIComponent(`ACCIDENT at ${landmark || "this spot"}${pin ? ` https://maps.google.com/?q=${pin.lat.toFixed(5)},${pin.lng.toFixed(5)}` : ""}`);

  return <View style={styles.screen}>
    <Header title={t("report_title")} testID="report-header" right={<LangToggle />} />
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      <Card style={styles.stepCard} testID="step-call-112">
        <Text style={styles.stepLabel}>{t("step")}</Text>
        <Text style={styles.stepTitle}>{t("call_now", { n: police })}</Text>
        <Text style={styles.stepText}>{t("parallel")}</Text>
        <Btn testID="dial-112-again" label={t("call", { n: police })} icon="call" tone="danger" big onPress={() => void Linking.openURL(`tel:${police}`)} />
      </Card>
      {phase === "locating" || phase === "sending" ? <View style={styles.state} testID="report-locating"><ActivityIndicator size="large" color={colors.brandPrimary} /><Text style={styles.stateText}>{phase === "locating" ? t("locating") : t("alerting")}</Text></View> : null}
      {phase === "manual" || phase === "error" ? <>
        {phase === "error" ? <Banner testID="report-send-error" tone="bad" text={t("send_error", { e: error })} /> : <Banner testID="gps-failed-banner" text={blocked ? t("gps_blocked") : t("gps_failed")} />}
        {blocked ? <Btn testID="open-settings-button" label={t("open_settings")} icon="settings" tone="ghost" onPress={() => void Linking.openSettings()} /> : null}
        {pin ? <LiveMap testID="pin-map" height={280} data={{ markers: [], pin }} onPinMove={(lat, lng) => setPin({ lat, lng })} /> : null}
        <TextInput testID="landmark-input" value={landmark} onChangeText={setLandmark} placeholder={t("landmark")} placeholderTextColor={colors.muted} style={styles.input} />
        <Btn testID="send-manual-report" label={t("send_alert")} icon="send" tone="danger" big disabled={!pin} onPress={() => pin && void send(pin.lat, pin.lng, false)} />
        <Btn testID="sms-location-button" label={t("sms_location")} icon="chatbox" tone="ghost" onPress={() => void Linking.openURL(`sms:${police}?body=${smsBody}`)} />
      </> : null}
    </KeyboardAwareScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: 20, gap: 14 },
  stepCard: { borderColor: c.error, borderWidth: 2 },
  stepLabel: { color: c.error, fontWeight: "900", fontSize: 12, letterSpacing: 1 },
  stepTitle: { fontSize: 24, fontWeight: "900", color: c.onSurface },
  stepText: { color: c.onSurfaceTertiary, fontSize: 14, lineHeight: 20 },
  state: { alignItems: "center", gap: 12, paddingVertical: 32 },
  stateText: { fontSize: 16, fontWeight: "700", color: c.onSurfaceSecondary },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: 14, fontSize: 16, color: c.onSurface },
}));
