import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Header } from "@/src/components/header";
import { Banner, Btn } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

export default function VolunteerScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [skills, setSkills] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true); setError("");
    try { await api("/volunteers", { method: "POST", body: { name, phone, skills } }); setDone(true); } catch (err) { setError(err instanceof Error ? err.message : "Failed"); } finally { setBusy(false); }
  };
  return <View style={styles.screen}>
    <Header title="First-aid volunteer" testID="volunteer-header" />
    <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      <Banner tone="info" icon="information-circle" text="Volunteers help until the ambulance arrives. Volunteers never replace ambulances." />
      {done ? <Banner testID="volunteer-success" tone="good" icon="checkmark-circle" text="Thank you! The admin will review and approve you." /> : <>
        <Text style={styles.label}>Name</Text><TextInput testID="volunteer-name" value={name} onChangeText={setName} style={styles.input} placeholderTextColor={colors.muted} placeholder="Full name" />
        <Text style={styles.label}>Phone</Text><TextInput testID="volunteer-phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} placeholderTextColor={colors.muted} placeholder="+91" />
        <Text style={styles.label}>Training</Text><TextInput testID="volunteer-skills" value={skills} onChangeText={setSkills} style={styles.input} placeholderTextColor={colors.muted} placeholder="e.g. CPR certified, nurse" />
        {error ? <Banner tone="bad" text={error} /> : null}
        <Btn testID="volunteer-submit" label="Register" icon="hand-left" loading={busy} disabled={name.length < 2 || phone.length < 6} onPress={() => void submit()} />
      </>}
    </KeyboardAwareScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: 20, gap: 10 },
  label: { fontWeight: "700", color: c.onSurfaceSecondary, marginTop: 4 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: 14, fontSize: 16, color: c.onSurface },
}));
