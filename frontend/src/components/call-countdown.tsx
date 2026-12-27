import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Btn } from "@/src/components/ui";
import { makeStyles } from "@/src/theme";

/** After an Accept the app auto-dials the matched person, with a 3-second Cancel. Shown as a bottom bar so the trip stays usable. */
export function CallCountdown({ phone, name, onDone }: { phone: string; name: string; onDone: () => void }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [left, setLeft] = useState(3);
  useEffect(() => {
    if (left <= 0) {
      void Linking.openURL(`tel:${phone.replace(/\s/g, "")}`).catch(() => undefined);
      onDone();
      return;
    }
    const timer = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [left, onDone, phone]);
  return <View testID="auto-dial-modal" pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 16 }]}>
    <View style={styles.bar}>
      <Text style={styles.count}>{left}</Text>
      <View style={styles.copy}><Text style={styles.title} numberOfLines={1}>Calling {name}</Text><Text style={styles.sub}>{phone}</Text></View>
      <Btn testID="auto-dial-cancel" label="Cancel" tone="ghost" style={styles.cancel} onPress={onDone} />
    </View>
  </View>;
}

const useStyles = makeStyles((c) => ({
  wrap: { position: "absolute", left: 16, right: 16 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.surfaceInverse, borderRadius: 16, padding: 12, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, elevation: 8 },
  count: { fontSize: 30, fontWeight: "900", color: c.brandTertiary, width: 32, textAlign: "center" },
  copy: { flex: 1 },
  title: { fontSize: 15, fontWeight: "800", color: c.onSurfaceInverse },
  sub: { fontSize: 13, color: c.brandTertiary },
  cancel: { minHeight: 44, paddingHorizontal: 14 },
}));
