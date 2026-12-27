import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles, useTheme } from "@/src/theme";

/** Sticky, safe-area aware header with a back button. */
export function Header({ title, right, testID }: { title: string; right?: React.ReactNode; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return <View testID={testID} style={[styles.bar, { paddingTop: insets.top + 8 }]}>
    <Pressable testID="header-back" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={styles.back}><Ionicons name="chevron-back" size={24} color={colors.onSurface} /></Pressable>
    <Text style={styles.title} numberOfLines={1}>{title}</Text>
    <View style={styles.right}>{right}</View>
  </View>;
}

export function IconTile({ icon, label, onPress, testID }: { icon: ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}><View style={styles.tileIcon}><Ionicons name={icon} size={24} color={colors.brandPrimary} /></View><Text style={styles.tileText} numberOfLines={2}>{label}</Text></Pressable>;
}

const useStyles = makeStyles((c) => ({
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingBottom: 10, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider, gap: 6 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: c.onSurface },
  right: { minWidth: 44, alignItems: "flex-end" },
  tile: { flex: 1, minHeight: 92, backgroundColor: c.surfaceSecondary, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 12, gap: 8, justifyContent: "center", alignItems: "center" },
  tilePressed: { opacity: 0.8 },
  tileIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  tileText: { fontSize: 13, fontWeight: "700", color: c.onSurfaceSecondary, textAlign: "center" },
}));
