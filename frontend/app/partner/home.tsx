import * as DocumentPicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, upload } from "@/src/api";
import { Header } from "@/src/components/header";
import { Banner, Btn, Card, Pill } from "@/src/components/ui";
import { AmbulanceHome } from "@/src/partner/ambulance-home";
import { HospitalHome } from "@/src/partner/hospital-home";
import { useMe, usePartnerToken, useRefreshMe, type Account } from "@/src/partner/use-partner";
import { stopBackgroundDuty } from "@/src/bg-location";
import { clearPartnerToken } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

function Approval({ me, token }: { me: Account; token: string }) {
  const styles = useStyles();
  const router = useRouter();
  const refresh = useRefreshMe();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const addDoc = async () => {
    const result = await DocumentPicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (result.canceled) return;
    setBusy(true); setNote("");
    try {
      const asset = result.assets[0];
      await upload("/accounts/documents", { uri: asset.uri, name: asset.fileName || "document.jpg", mimeType: asset.mimeType || "image/jpeg" }, { token });
      setNote("Document uploaded.");
      await refresh();
    } catch (err) { setNote(err instanceof Error ? err.message : "Upload failed"); } finally { setBusy(false); }
  };
  const resubmit = async () => { await api("/accounts/me", { method: "PATCH", token, body: { resubmit: true } }); await refresh(); };
  return <Card testID="approval-card">
    <Pill testID="approval-status" label={me.approval === "pending" ? "Waiting for approval" : "Rejected"} tone={me.approval === "pending" ? "warn" : "bad"} />
    {me.approval === "rejected" ? <Banner testID="reject-reason" tone="bad" text={`Reason: ${me.reject_reason || "not given"}. Upload again and re-submit.`} /> : <Text style={styles.text}>The admin checks your documents. You will start getting accident alerts once approved.</Text>}
    <Text style={styles.label}>Documents ({me.documents.length})</Text>
    {me.documents.map((d) => <Text key={d.id} style={styles.doc}>• {d.name}</Text>)}
    <Text style={styles.hint}>{me.kind === "ambulance" ? "Upload driving licence, vehicle RC, permit and insurance." : "Upload registration certificate and licence."}</Text>
    <Btn testID="upload-document-button" label="Upload document photo" icon="cloud-upload" tone="ghost" loading={busy} onPress={() => void addDoc()} />
    {me.approval === "rejected" ? <Btn testID="resubmit-button" label="Re-submit for approval" icon="refresh" onPress={() => void resubmit()} /> : null}
    {note ? <Text style={styles.note}>{note}</Text> : null}
    <Btn testID="view-my-terms" label="Read terms" tone="ghost" icon="document-text" onPress={() => router.push(`/terms/${me.kind}`)} />
  </Card>;
}

export default function PartnerHome() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const token = usePartnerToken();
  const me = useMe(token);
  const refresh = useRefreshMe();
  const logout = async () => {
    if (token) await api("/accounts/logout", { method: "POST", token }).catch(() => undefined);
    await stopBackgroundDuty();
    await clearPartnerToken();
    router.replace("/partner");
  };
  const signedOut = token === null || (me.error as { status?: number } | null)?.status === 401;
  useEffect(() => { if (signedOut) void clearPartnerToken().then(() => router.replace("/partner")); }, [signedOut, router]);
  if (signedOut) return null;
  const termsOutdated = me.data && (me.data.terms_version ?? 0) < (me.data.terms_latest ?? 0);
  return <View style={styles.screen}>
    <Header title={me.data?.name ?? "Partner"} testID="partner-home-header" right={<Btn testID="partner-logout" label="" icon="log-out" tone="ghost" style={styles.iconBtn} onPress={() => void logout()} />} />
    {!me.data || !token ? <View style={styles.center}>{me.isError ? <Banner tone="bad" text={(me.error as Error).message} /> : <ActivityIndicator size="large" color={colors.brandPrimary} />}</View> : termsOutdated ? <ScrollView contentContainerStyle={styles.content}>
      <Banner testID="terms-updated-banner" tone="warn" text="Terms were updated. Please read and accept to continue." />
      <Btn testID="read-new-terms" label="Read terms" tone="ghost" icon="document-text" onPress={() => router.push(`/terms/${me.data?.kind}`)} />
      <Btn testID="accept-new-terms" label="I agree" icon="checkmark" onPress={() => void api("/accounts/terms/accept", { method: "POST", token }).then(refresh)} />
    </ScrollView> : me.data.approval !== "approved" ? <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}><Approval me={me.data} token={token} /></ScrollView> : me.data.kind === "ambulance" ? <AmbulanceHome me={me.data} token={token} /> : <HospitalHome me={me.data} token={token} />}
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20 },
  content: { padding: 20, gap: 12 },
  iconBtn: { minHeight: 44, width: 44, paddingHorizontal: 0 },
  text: { color: c.onSurfaceSecondary, fontSize: 15, lineHeight: 21 },
  label: { fontWeight: "800", color: c.onSurface, marginTop: 6 },
  doc: { color: c.onSurfaceTertiary },
  hint: { color: c.muted, fontSize: 13 },
  note: { color: c.brandSecondary, fontWeight: "700" },
}));
