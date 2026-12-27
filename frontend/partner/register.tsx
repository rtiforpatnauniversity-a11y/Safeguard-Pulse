import * as Location from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Chips } from "@/src/components/chips";
import { Header } from "@/src/components/header";
import { LiveMap } from "@/src/components/live-map";
import { Banner, Btn } from "@/src/components/ui";
import { usePublicConfig } from "@/src/public-config";
import { setPartnerToken } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

const AMB_TYPES = ["government", "free", "charity", "private"];
const EQUIPMENT = ["Oxygen", "Stretcher", "First aid kit", "Defibrillator", "Ventilator", "Spine board"];
const FACILITIES = ["Emergency", "Trauma", "ICU", "Blood bank", "Neuro surgery", "Burns", "Orthopaedic", "CT scan"];

export default function PartnerRegister() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const config = usePublicConfig();
  const { kind = "ambulance" } = useLocalSearchParams<{ kind: "ambulance" | "hospital" }>();
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "", vehicle_no: "", licence_no: "", address: "" });
  const [ambType, setAmbType] = useState("government");
  const [equipment, setEquipment] = useState<string[]>(["First aid kit"]);
  const [facilities, setFacilities] = useState<string[]>(["Emergency"]);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));
  const toggle = (list: string[], setter: (v: string[]) => void) => (v: string) => setter(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const center = pin ?? (config.data ? { lat: config.data.pilot_area.lat, lng: config.data.pilot_area.lng } : null);

  const useMyLocation = async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") { setError("Location not allowed - move the pin on the map instead."); return; }
    const fix = await Location.getCurrentPositionAsync({});
    setPin({ lat: fix.coords.latitude, lng: fix.coords.longitude });
  };

  const submit = async () => {
    setBusy(true); setError("");
    try {
      const res = await api<{ token: string }>("/accounts/register", { method: "POST", body: { kind, ...form, amb_type: ambType, equipment, facilities, lat: center?.lat, lng: center?.lng, agree_terms: agree } });
      await setPartnerToken(res.token);
      router.replace("/partner/home");
    } catch (err) { setError(err instanceof Error ? err.message : "Registration failed"); } finally { setBusy(false); }
  };

  const field = (key: keyof typeof form, label: string, extra: object = {}) => <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput testID={`register-${key}-input`} value={form[key]} onChangeText={set(key)} placeholderTextColor={colors.muted} placeholder={label} style={styles.input} {...extra} /></View>;

  return <View style={styles.screen}>
    <Header title={kind === "ambulance" ? "Register ambulance" : "Register hospital"} testID="register-header" />
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      {field("name", kind === "ambulance" ? "Driver / service name" : "Hospital name")}
      {field("email", "Email", { autoCapitalize: "none", keyboardType: "email-address" })}
      {field("password", "Password (min 6)", { secureTextEntry: true })}
      {field("phone", kind === "ambulance" ? "Phone" : "Reception phone", { keyboardType: "phone-pad" })}
      {kind === "ambulance" ? <>
        {field("vehicle_no", "Vehicle number", { autoCapitalize: "characters" })}
        {field("licence_no", "Driving licence number", { autoCapitalize: "characters" })}
        <Text style={styles.label}>Type</Text>
        <Chips testID="amb-type" options={AMB_TYPES} value={[ambType]} onToggle={setAmbType} />
        <Text style={styles.label}>Equipment</Text>
        <Chips testID="equipment" options={EQUIPMENT} value={equipment} onToggle={toggle(equipment, setEquipment)} />
      </> : <>
        {field("address", "Full address")}
        <Text style={styles.label}>Map pin (tap or drag)</Text>
        {center ? <LiveMap testID="hospital-pin-map" height={220} data={{ markers: [], pin: center }} onPinMove={(lat, lng) => setPin({ lat, lng })} /> : null}
        <Btn testID="use-my-location" label="Use my location" icon="locate" tone="ghost" onPress={() => void useMyLocation()} />
        <Text style={styles.label}>Facilities</Text>
        <Chips testID="facilities" options={FACILITIES} value={facilities} onToggle={toggle(facilities, setFacilities)} />
      </>}
      <Banner tone="info" icon="document-attach" text="After registering, upload your documents. The admin approves your account before you get alerts." />
      <Pressable testID="agree-terms-checkbox" onPress={() => setAgree((v) => !v)} style={styles.agree}>
        <View style={[styles.box, agree && styles.boxOn]}>{agree ? <Text style={styles.tick}>✓</Text> : null}</View>
        <Text style={styles.agreeText}>I agree to the {kind} terms</Text>
      </Pressable>
      <Btn testID="view-terms-link" label="Read terms" tone="ghost" icon="document-text" onPress={() => router.push(`/terms/${kind}`)} />
      {error ? <Banner testID="register-error" tone="bad" text={error} /> : null}
      <Btn testID="register-submit" label="Register" icon="checkmark-circle" loading={busy} disabled={!agree} onPress={() => void submit()} />
    </KeyboardAwareScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: 20, gap: 10 },
  field: { gap: 6 },
  label: { fontWeight: "700", color: c.onSurfaceSecondary, marginTop: 4 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: 14, fontSize: 16, color: c.onSurface },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: c.border, justifyContent: "center", backgroundColor: c.surfaceSecondary },
  chipOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontWeight: "700", color: c.onSurfaceSecondary, textTransform: "capitalize" },
  chipTextOn: { color: c.onBrandPrimary },
  agree: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: c.brandPrimary },
  tick: { color: c.onBrandPrimary, fontWeight: "900" },
  agreeText: { fontSize: 16, fontWeight: "700", color: c.onSurface },
}));
