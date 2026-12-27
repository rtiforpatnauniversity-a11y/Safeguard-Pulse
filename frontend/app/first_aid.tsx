import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Header } from "@/src/components/header";
import { Banner, Card } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";
import { speak, stopSpeaking } from "@/src/voice";
import { setLang, useT } from "@/src/i18n";

export type FirstAidItem = { id: string; icon: string; title_en: string; title_hi: string; steps_en: string[]; steps_hi: string[] };

export default function FirstAidScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { lang } = useT();
  const [voiceNote, setVoiceNote] = useState("");
  const query = useQuery({ queryKey: ["first-aid"], queryFn: () => api<FirstAidItem[]>("/first-aid") });
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => stopSpeaking, []);
  const play = (id: string, text: string) => {
    if (playing === id) { stopSpeaking(); setPlaying(null); return; }
    setVoiceNote(""); setPlaying(id);
    speak(text, lang).catch(() => setVoiceNote(lang === "en" ? "Voice needs internet." : "आवाज़ के लिए इंटरनेट चाहिए।")).finally(() => setPlaying((p) => (p === id ? null : p)));
  };

  return <View style={styles.screen}>
    <Header title={lang === "en" ? "First aid" : "प्राथमिक उपचार"} testID="first-aid-header" right={<View style={styles.langRow}>
      {(["en", "hi"] as const).map((l) => <Pressable key={l} testID={`lang-${l}`} onPress={() => setLang(l)} style={[styles.lang, lang === l && styles.langOn]}><Text style={[styles.langText, lang === l && styles.langTextOn]}>{l === "en" ? "EN" : "हि"}</Text></Pressable>)}
    </View>} />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      <Banner testID="awaiting-doctor-approval" tone="warn" icon="time" text={lang === "en" ? "Awaiting doctor approval. Follow 112 / 108 instructions first." : "डॉक्टर की मंज़ूरी बाकी है। पहले 112 / 108 के निर्देश मानें।"} />
      {voiceNote ? <Text style={styles.voiceNote}>{voiceNote}</Text> : null}
      {query.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
      {(query.data ?? []).map((item) => {
        const title = lang === "en" ? item.title_en : item.title_hi;
        const steps = lang === "en" ? item.steps_en : item.steps_hi;
        return <Card key={item.id} testID={`first-aid-${item.id}`}>
          <View style={styles.titleRow}>
            <View style={styles.picture}><Ionicons name={item.icon as never} size={34} color={colors.brandPrimary} /></View>
            <Text style={styles.title}>{title}</Text>
            <Pressable testID={`speak-${item.id}`} accessibilityLabel="Play voice" onPress={() => play(item.id, `${title}. ${steps.join(". ")}`)} style={styles.speak}><Ionicons name={playing === item.id ? "stop" : "volume-high"} size={22} color={colors.onBrandPrimary} /></Pressable>
          </View>
          {steps.map((step, index) => <View key={step} style={styles.step}><Text style={styles.stepNum}>{index + 1}</Text><Text style={styles.stepText}>{step}</Text></View>)}
        </Card>;
      })}
    </ScrollView>
  </View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { padding: 20, gap: 14 },
  langRow: { flexDirection: "row", gap: 6 },
  lang: { minWidth: 44, minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  langOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  langText: { fontWeight: "800", color: c.onSurfaceSecondary },
  langTextOn: { color: c.onBrandPrimary },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  picture: { width: 60, height: 60, borderRadius: 16, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 18, fontWeight: "900", color: c.onSurface },
  speak: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  step: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: c.surfaceTertiary, textAlign: "center", lineHeight: 26, fontWeight: "800", color: c.onSurfaceTertiary, overflow: "hidden" },
  stepText: { flex: 1, fontSize: 16, color: c.onSurfaceSecondary, lineHeight: 23 },
  voiceNote: { color: c.muted, fontSize: 13 },
}));
