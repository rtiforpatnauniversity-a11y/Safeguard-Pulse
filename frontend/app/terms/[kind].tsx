import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Header } from "@/src/components/header";
import { Card } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

export default function TermsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const query = useQuery({ queryKey: ["terms", kind], queryFn: () => api<{ text: string; version: number; at: string }>(`/terms/${kind}`) });
  return <View style={styles.screen}>
    <Header title={`${kind?.[0]?.toUpperCase()}${kind?.slice(1)} terms`} testID="terms-header" />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      {query.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
      {query.data ? <Card testID="terms-body"><Text style={styles.version}>Version {query.data.version}</Text><Text style={styles.text}>{query.data.text}</Text></Card> : null}
    </ScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: 20 },
  version: { color: c.muted, fontWeight: "700" },
  text: { fontSize: 16, lineHeight: 25, color: c.onSurfaceSecondary },
}));
