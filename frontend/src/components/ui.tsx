import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { makeStyles, useTheme } from "@/src/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];
type Tone = "primary" | "danger" | "ghost" | "success" | "warning" | "dark";

export function Btn({ label, onPress, icon, tone = "primary", loading, disabled, testID, style, big }: { label: string; onPress: () => void; icon?: IconName; tone?: Tone; loading?: boolean; disabled?: boolean; testID?: string; style?: StyleProp<ViewStyle>; big?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const bg = { primary: colors.brandPrimary, danger: colors.error, ghost: colors.surfaceSecondary, success: colors.success, warning: colors.warning, dark: colors.surfaceInverse }[tone];
  const fg = tone === "ghost" ? colors.onSurface : colors.onBrandPrimary;
  return <Pressable testID={testID} accessibilityRole="button" onPress={onPress} disabled={disabled || loading} style={({ pressed }) => [styles.btn, big && styles.big, { backgroundColor: bg }, tone === "ghost" && styles.ghost, pressed && styles.pressed, (disabled || loading) && styles.disabled, style]}>
    {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={big ? 26 : 20} color={fg} /> : null}
    <Text style={[styles.btnText, big && styles.bigText, { color: fg }]} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const styles = useStyles();
  return <View testID={testID} style={[styles.card, style]}>{children}</View>;
}

export function Pill({ label, tone = "neutral", testID }: { label: string; tone?: "neutral" | "good" | "bad" | "warn" | "brand"; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const map = { neutral: [colors.surfaceTertiary, colors.onSurfaceTertiary], good: [colors.success, colors.onSuccess], bad: [colors.error, colors.onError], warn: [colors.warning, colors.onWarning], brand: [colors.brandTertiary, colors.onBrandTertiary] }[tone];
  return <View testID={testID} style={[styles.pill, { backgroundColor: map[0] }]}><Text style={[styles.pillText, { color: map[1] }]}>{label}</Text></View>;
}

export function Banner({ text, tone = "warn", testID, icon = "alert-circle" }: { text: string; tone?: "warn" | "bad" | "info" | "good"; testID?: string; icon?: IconName }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const bg = { warn: colors.warning, bad: colors.error, info: colors.brandSecondary, good: colors.success }[tone];
  return <View testID={testID} style={[styles.banner, { backgroundColor: bg }]}><Ionicons name={icon} size={20} color={colors.onError} /><Text style={styles.bannerText}>{text}</Text></View>;
}

export function Section({ title, right }: { title: string; right?: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{right}</View>;
}

export function Toggle({ label, value, onChange, testID, yes = "Yes", no = "No" }: { label: string; value: boolean | null | undefined; onChange: (v: boolean) => void; testID?: string; yes?: string; no?: string }) {
  const styles = useStyles();
  return <View style={styles.toggleRow}><Text style={styles.toggleLabel}>{label}</Text><View style={styles.toggleBtns}>
    <Pressable testID={`${testID}-yes`} onPress={() => onChange(true)} style={[styles.choice, value === true && styles.choiceOn]}><Text style={[styles.choiceText, value === true && styles.choiceTextOn]}>{yes}</Text></Pressable>
    <Pressable testID={`${testID}-no`} onPress={() => onChange(false)} style={[styles.choice, value === false && styles.choiceOn]}><Text style={[styles.choiceText, value === false && styles.choiceTextOn]}>{no}</Text></Pressable>
  </View></View>;
}

export const useStyles = makeStyles((c) => ({
  btn: { minHeight: 52, borderRadius: 14, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  big: { minHeight: 64, borderRadius: 18 },
  ghost: { borderWidth: 1, borderColor: c.border },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
  btnText: { fontSize: 16, fontWeight: "800", flexShrink: 1 },
  bigText: { fontSize: 19 },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: c.border, gap: 10 },
  pill: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5, alignSelf: "flex-start" },
  pillText: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.4 },
  banner: { borderRadius: 12, padding: 12, flexDirection: "row", gap: 10, alignItems: "center" },
  bannerText: { color: c.onError, fontWeight: "700", fontSize: 14, flex: 1, lineHeight: 19 },
  section: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: c.onSurface },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  toggleLabel: { color: c.onSurfaceSecondary, fontSize: 15, fontWeight: "600", flex: 1 },
  toggleBtns: { flexDirection: "row", gap: 8 },
  choice: { minWidth: 64, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.surface },
  choiceOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  choiceText: { fontWeight: "700", color: c.onSurfaceSecondary },
  choiceTextOn: { color: c.onBrandPrimary },
}));
