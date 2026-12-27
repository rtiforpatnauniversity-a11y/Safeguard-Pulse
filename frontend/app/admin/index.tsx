import { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { AdminAccounts, AdminApprovals } from "@/src/admin/accounts";
import { AdminAds } from "@/src/admin/ads";
import { AdminDashboard } from "@/src/admin/dashboard";
import { AdminExtras } from "@/src/admin/extras";
import { AdminHotspots } from "@/src/admin/hotspots";
import { AdminIncidents, AdminLiveMap } from "@/src/admin/incidents";
import { AdminSettings, AdminTerms } from "@/src/admin/terms-settings";
import { Banner, Btn } from "@/src/components/ui";
import { clearAdminToken, getAdminToken, setAdminToken } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";
import { Pressable } from "react-native";

const SECTIONS = [["dashboard", "Dashboard"], ["approvals", "Approvals"], ["accounts", "Accounts"], ["map", "Live map"], ["hotspots", "Hotspots"], ["incidents", "Incidents"], ["ads", "Ads"], ["terms", "Terms"], ["settings", "Settings"], ["extras", "Extras"]] as const;

function AdminLogin({ onToken }: { onToken: (t: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const login = async () => {
    setBusy(true); setError(""); setNote("");
    try { const res = await api<{ token: string }>("/admin/login", { method: "POST", body: { email, password } }); await setAdminToken(res.token); onToken(res.token); } catch (err) { setError(err instanceof Error ? err.message : "Login failed"); } finally { setBusy(false); }
  };
  const reset = async () => {
    setError(""); setNote("");
    try { await api("/admin/reset-password", { method: "POST", body: { email, password: "x" } }); setNote("Password reset to the initial password and unlocked."); } catch (err) { setError(err instanceof Error ? err.message : "Reset failed"); }
  };
  return <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={[styles.loginContent, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
    <Text style={styles.loginTitle}>Admin panel</Text>
    <Text style={styles.meta}>Only the authorised admin email can enter.</Text>
    <TextInput testID="admin-email-input" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Admin email" placeholderTextColor={colors.muted} style={styles.input} />
    <TextInput testID="admin-password-input" value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" placeholderTextColor={colors.muted} style={styles.input} />
    {error ? <Banner testID="admin-login-error" tone="bad" text={error} /> : null}
    {note ? <Banner testID="admin-reset-note" tone="good" text={note} /> : null}
    <Btn testID="admin-login-button" label="Enter admin panel" icon="shield-checkmark" loading={busy} onPress={() => void login()} />
    <Btn testID="admin-reset-button" label="Forgot password? Reset" tone="ghost" onPress={() => void reset()} />
  </KeyboardAwareScrollView>;
}

export default function AdminScreen() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [section, setSection] = useState<string>("dashboard");
  const [sticker, setSticker] = useState<{ lat: number; lng: number; place: string } | null>(null);
  useEffect(() => { void getAdminToken().then((t) => setToken(t || null)); }, []);
  useEffect(() => {
    if (!token) return;
    void api("/admin/dashboard", { token, retries: 0 }).catch((err: { status?: number }) => { if (err.status === 401) { void clearAdminToken(); setToken(null); } });
  }, [token]);
  if (token === undefined) return <View style={styles.screen} />;
  if (!token) return <View style={styles.screen}><AdminLogin onToken={setToken} /></View>;
  const logout = async () => { await clearAdminToken(); setToken(null); };
  return <View style={styles.screen}>
    <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
      <View style={styles.titleRow}><Text style={styles.title}>Admin</Text><Btn testID="admin-logout" label="Log out" tone="ghost" icon="log-out" style={styles.logout} onPress={() => void logout()} /></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} style={styles.chipScroll}>
        {SECTIONS.map(([key, label]) => <Pressable key={key} testID={`admin-section-${key}`} onPress={() => setSection(key)} style={[styles.chip, section === key && styles.chipOn]}><Text style={[styles.chipText, section === key && styles.chipTextOn]}>{label}</Text></Pressable>)}
      </ScrollView>
    </View>
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      {section === "dashboard" ? <AdminDashboard token={token} onOpen={setSection} /> : null}
      {section === "approvals" ? <AdminApprovals token={token} /> : null}
      {section === "accounts" ? <AdminAccounts token={token} /> : null}
      {section === "map" ? <AdminLiveMap token={token} /> : null}
      {section === "hotspots" ? <AdminHotspots token={token} onSticker={(spot) => { setSticker(spot); setSection("extras"); }} /> : null}
      {section === "incidents" ? <AdminIncidents token={token} /> : null}
      {section === "ads" ? <AdminAds token={token} /> : null}
      {section === "terms" ? <AdminTerms token={token} /> : null}
      {section === "settings" ? <AdminSettings token={token} /> : null}
      {section === "extras" ? <AdminExtras token={token} sticker={sticker} /> : null}
    </KeyboardAwareScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  top: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  titleRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
  title: { flex: 1, fontSize: 24, fontWeight: "900", color: c.onSurface },
  logout: { minHeight: 40, paddingHorizontal: 12 },
  chipScroll: { height: 56, flexGrow: 0 },
  chipRow: { gap: 8, paddingHorizontal: 16, alignItems: "center" },
  chip: { height: 36, flexShrink: 0, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.border, justifyContent: "center", backgroundColor: c.surfaceSecondary },
  chipOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontWeight: "700", color: c.onSurfaceSecondary },
  chipTextOn: { color: c.onBrandPrimary },
  loginContent: { padding: 24, gap: 12, maxWidth: 480, width: "100%", alignSelf: "center" },
  loginTitle: { fontSize: 30, fontWeight: "900", color: c.onSurface },
  meta: { color: c.muted, fontSize: 14 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: 14, fontSize: 16, color: c.onSurface },
}));
