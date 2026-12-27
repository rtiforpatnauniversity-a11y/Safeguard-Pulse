import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Header } from "@/src/components/header";
import { Banner, Btn } from "@/src/components/ui";
import { getPartnerToken, setPartnerToken } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

export default function PartnerLogin() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { void getPartnerToken().then((t) => { if (t) router.replace("/partner/home"); }); }, [router]);
  const login = async () => {
    setBusy(true); setError("");
    try {
      const res = await api<{ token: string }>("/accounts/login", { method: "POST", body: { email, password } });
      await setPartnerToken(res.token);
      router.replace("/partner/home");
    } catch (err) { setError(err instanceof Error ? err.message : "Login failed"); } finally { setBusy(false); }
  };
  return <View style={styles.screen}>
    <Header title="Ambulance & Hospital" testID="partner-login-header" />
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      <Text style={styles.title}>Sign in</Text>
      <TextInput testID="partner-email-input" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email" placeholderTextColor={colors.muted} style={styles.input} />
      <TextInput testID="partner-password-input" value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" placeholderTextColor={colors.muted} style={styles.input} />
      {error ? <Banner testID="partner-login-error" tone="bad" text={error} /> : null}
      <Btn testID="partner-login-button" label="Sign in" icon="log-in" loading={busy} onPress={() => void login()} />
      <Text style={styles.or}>New here? Register your service</Text>
      <View style={styles.row}>
        <Btn testID="register-ambulance-button" label="Ambulance" icon="car" tone="ghost" style={styles.flex} onPress={() => router.push("/partner/register?kind=ambulance")} />
        <Btn testID="register-hospital-button" label="Hospital" icon="business" tone="ghost" style={styles.flex} onPress={() => router.push("/partner/register?kind=hospital")} />
      </View>
    </KeyboardAwareScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 26, fontWeight: "900", color: c.onSurface },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: 14, fontSize: 16, color: c.onSurface },
  or: { textAlign: "center", color: c.muted, marginTop: 16 },
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
}));
