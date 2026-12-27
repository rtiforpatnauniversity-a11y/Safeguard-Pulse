import { Pressable, Text, View } from "react-native";
import { makeStyles } from "@/src/theme";

export function Chips({ options, value, onToggle, testID }: { options: string[]; value: string[]; onToggle: (v: string) => void; testID: string }) {
  const styles = useStyles();
  return <View style={styles.chips}>{options.map((o) => <Pressable key={o} testID={`${testID}-${o.replace(/\s/g, "-").toLowerCase()}`} onPress={() => onToggle(o)} style={[styles.chip, value.includes(o) && styles.chipOn]}><Text style={[styles.chipText, value.includes(o) && styles.chipTextOn]}>{o}</Text></Pressable>)}</View>;
}

const useStyles = makeStyles((c) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: c.border, justifyContent: "center", backgroundColor: c.surfaceSecondary },
  chipOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontWeight: "700", color: c.onSurfaceSecondary, textTransform: "capitalize" },
  chipTextOn: { color: c.onBrandPrimary },
}));
