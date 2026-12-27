import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { Modal, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Btn } from "@/src/components/ui";
import { storage } from "@/src/utils/storage";
import { makeStyles, useTheme } from "@/src/theme";

const KEY = "permission_intro_done";
const items = [
  { icon: "notifications", title: "Alerts", text: "Loud alerts reach you even when the app is closed." },
  { icon: "location", title: "Location", text: "Sends the exact accident spot to responders." },
  { icon: "call", title: "Calls", text: "Opens the dialer for 112 and calls the matched person." },
  { icon: "volume-high", title: "Loud alerts", text: "Rings and vibrates so nobody misses an emergency." },
] as const;

/** First-open popup: explains why each permission matters, then asks. Skipping never blocks reporting. */
export function PermissionIntro() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void storage.getItem(KEY, false).then((done) => setVisible(!done)); }, []);
  const close = async () => { await storage.setItem(KEY, true); setVisible(false); };
  const allow = async () => {
    setBusy(true);
    try {
      const loc = await Location.getForegroundPermissionsAsync();
      if (loc.status !== "granted" && loc.canAskAgain) await Location.requestForegroundPermissionsAsync();
      if (Platform.OS !== "web") {
        const notif = await Notifications.getPermissionsAsync();
        if (notif.status !== "granted" && notif.canAskAgain) await Notifications.requestPermissionsAsync();
      }
    } catch { /* permission prompts can fail on web; the app still works */ }
    setBusy(false);
    await close();
  };
  return <Modal visible={visible} animationType="slide" transparent onRequestClose={() => void close()}>
    <View style={styles.backdrop}><View testID="permission-intro" style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Help arrives faster</Text>
        <Text style={styles.sub}>All alerts are ON by default. Allow these so the app can work in an emergency.</Text>
        {items.map((item) => <View key={item.title} style={styles.row}><View style={styles.icon}><Ionicons name={item.icon} size={22} color={colors.brandPrimary} /></View><View style={styles.copy}><Text style={styles.rowTitle}>{item.title}</Text><Text style={styles.rowText}>{item.text}</Text></View></View>)}
      </ScrollView>
      <Btn testID="permission-allow" label="Allow and continue" icon="checkmark-circle" onPress={() => void allow()} loading={busy} />
      <Btn testID="permission-later" label="Later" tone="ghost" onPress={() => void close()} />
    </View></View>
  </Modal>;
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10, maxHeight: "90%" },
  content: { gap: 14, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: "900", color: c.onSurface },
  sub: { fontSize: 15, color: c.onSurfaceTertiary, lineHeight: 21 },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: "800", color: c.onSurface },
  rowText: { fontSize: 13, color: c.muted, lineHeight: 18 },
}));
