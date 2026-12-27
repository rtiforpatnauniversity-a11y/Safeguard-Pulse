import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API_URL, api } from "@/src/api";
import { IconTile } from "@/src/components/header";
import { Banner, Btn } from "@/src/components/ui";
import { lastIncidentKey } from "@/src/session";
import { usePublicConfig, type PublicConfig } from "@/src/public-config";
import { LangToggle, useT } from "@/src/i18n";
import { storage } from "@/src/utils/storage";
import { makeStyles, useTheme } from "@/src/theme";

function AdBanner({ ads }: { ads: PublicConfig["ads"] }) {
  const styles = useStyles();
  const [index, setIndex] = useState(0);
  const ad = ads[index % ads.length];
  useEffect(() => {
    if (ads.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % ads.length), 4000);
    return () => clearInterval(timer);
  }, [ads.length]);
  useEffect(() => { if (ad) void api(`/public/ads/${ad.id}/view`, { method: "POST", retries: 0 }).catch(() => undefined); }, [ad]);
  if (!ad) return null;
  const tap = () => { void api(`/public/ads/${ad.id}/tap`, { method: "POST", retries: 0 }).catch(() => undefined); if (ad.link) void Linking.openURL(ad.link); };
  return <Pressable testID="ad-banner" onPress={tap} style={styles.ad}><Image source={{ uri: `${API_URL}/api/public/ads/${ad.id}/image` }} style={styles.adImage} contentFit="cover" /><Text style={styles.adTag}>AD</Text></Pressable>;
}

export default function PublicHome() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const config = usePublicConfig();
  const { t } = useT();
  const [lastIncident, setLastIncident] = useState<string | null>(null);
  const numbers = config.data?.numbers ?? { police: "112", ambulance: "108" };
  useFocusEffect(useCallback(() => { void storage.getItem(lastIncidentKey, "").then((v) => setLastIncident(v ? String(v) : null)); }, []));

  return <View style={styles.screen}>
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}>
      {config.data?.ads.length ? <AdBanner ads={config.data.ads} /> : null}
      <View style={styles.brandRow}><View style={styles.logo}><Ionicons name="medkit" size={20} color={colors.onBrandPrimary} /></View><Text style={styles.brand}>Rescue Link</Text>{config.data?.drill_mode ? <Text style={styles.drill}>DRILL</Text> : null}<LangToggle /></View>
      <Pressable testID="report-accident-button" accessibilityRole="button" onPress={() => router.push("/report")} style={({ pressed }) => [styles.sos, pressed && styles.sosPressed]}>
        <Ionicons name="warning" size={44} color={colors.onError} />
        <Text style={styles.sosText}>{t("report_accident")}</Text>
        <Text style={styles.sosSub}>{t("report_sub", { n: numbers.police })}</Text>
      </Pressable>
      <View style={styles.callRow}>
        <Btn testID="call-112-button" label={t("call", { n: numbers.police })} icon="call" tone="dark" big style={styles.flex} onPress={() => void Linking.openURL(`tel:${numbers.police}`)} />
        <Btn testID="call-108-button" label={t("call", { n: numbers.ambulance })} icon="medical" tone="primary" big style={styles.flex} onPress={() => void Linking.openURL(`tel:${numbers.ambulance}`)} />
      </View>
      {lastIncident ? <Btn testID="resume-report-button" label={t("track")} icon="navigate" tone="ghost" onPress={() => router.push(`/incident/${lastIncident}`)} /> : null}
      <View style={styles.tiles}>
        <IconTile testID="first-aid-tile" icon="bandage" label={t("first_aid")} onPress={() => router.push("/first-aid")} />
        <IconTile testID="volunteer-tile" icon="hand-left" label={t("volunteer")} onPress={() => router.push("/volunteer")} />
        <IconTile testID="partner-tile" icon="car" label={t("partner")} onPress={() => router.push("/partner")} />
      </View>
      <Banner testID="good-samaritan-note" tone="good" icon="shield-checkmark" text={t("samaritan")} />
      <Pressable testID="public-terms-link" onPress={() => router.push("/terms/public")} style={styles.termsLink}><Text style={styles.termsText}>{t("terms")}</Text></Pressable>
    </ScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { paddingHorizontal: 20, gap: 16 },
  ad: { height: 56, borderRadius: 12, overflow: "hidden", backgroundColor: c.surfaceTertiary },
  adImage: { width: "100%", height: "100%" },
  adTag: { position: "absolute", top: 4, right: 6, fontSize: 9, fontWeight: "800", color: c.onSurfaceInverse, backgroundColor: c.surfaceInverse, paddingHorizontal: 4, borderRadius: 4 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 10, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  brand: { fontSize: 20, fontWeight: "900", color: c.onSurface, flex: 1 },
  drill: { color: c.onWarning, backgroundColor: c.warning, fontWeight: "900", fontSize: 11, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  sos: { backgroundColor: c.error, borderRadius: 28, minHeight: 210, alignItems: "center", justifyContent: "center", gap: 8, padding: 20, shadowColor: c.error, shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  sosPressed: { transform: [{ scale: 0.98 }], opacity: 0.92 },
  sosText: { color: c.onError, fontSize: 30, fontWeight: "900", textAlign: "center" },
  sosSub: { color: c.onError, fontSize: 14, opacity: 0.9, fontWeight: "600" },
  callRow: { flexDirection: "row", gap: 12 },
  flex: { flex: 1 },
  tiles: { flexDirection: "row", gap: 10 },
  termsLink: { alignSelf: "center", minHeight: 44, justifyContent: "center" },
  termsText: { color: c.brandPrimary, fontWeight: "700", textDecorationLine: "underline" },
}));
