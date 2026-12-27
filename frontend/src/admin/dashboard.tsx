import { useEffect, useState } from "react";
import { Platform, Text, TextInput, Vibration, View } from "react-native";
import { Banner, Btn, Card, Section } from "@/src/components/ui";
import { useAdmin, useAdminAction, useAdminStyles, type AdminProps } from "@/src/admin/common";
import { useTheme } from "@/src/theme";

type Dashboard = { today_accidents: number; active_ambulances: number; unanswered: number; avg_response_s: number | null; pending_approvals: number; active_incidents: number; alerts: { id: string; kind: string; message: string; at: string }[]; must_change: boolean; test_mode: boolean; drill_mode: boolean };

export function AdminDashboard({ token, onOpen }: AdminProps & { onOpen: (section: string) => void }) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const dash = useAdmin<Dashboard>(token, "/admin/dashboard", 4000);
  const { run, error } = useAdminAction(token);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwNote, setPwNote] = useState("");
  const d = dash.data;
  const ringing = (d?.unanswered ?? 0) > 0;

  // The admin screen rings while an accident has gone unanswered.
  useEffect(() => {
    if (Platform.OS === "web") return;
    if (ringing) Vibration.vibrate([0, 1000, 600], true);
    else Vibration.cancel();
    return () => Vibration.cancel();
  }, [ringing]);

  const changePassword = async () => {
    const res = await run("/admin/change-password", "POST", { current_password: current, new_password: next });
    if (res) { setPwNote("Password changed."); setCurrent(""); setNext(""); }
  };

  return <View style={styles.content}>
    {ringing ? <Banner testID="admin-ringing-banner" tone="bad" icon="alarm" text={`${d?.unanswered} accident(s) with no ambulance accepted. Call drivers now.`} /> : null}
    {d?.test_mode ? <Banner testID="test-mode-banner" tone="warn" text="Test Mode is ON: demo fleet active, all calls/SMS are SIMULATED." /> : null}
    {d?.drill_mode ? <Banner tone="info" text="Drill Mode is ON: new reports are marked DRILL." /> : null}
    <View style={styles.metricGrid}>
      {[["Today's accidents", d?.today_accidents, "metric-today"], ["Active ambulances", d?.active_ambulances, "metric-active-amb"], ["Unanswered alerts", d?.unanswered, "metric-unanswered"], ["Avg response", d?.avg_response_s != null ? `${d.avg_response_s}s` : "–", "metric-avg"], ["Active incidents", d?.active_incidents, "metric-active-inc"], ["Pending approvals", d?.pending_approvals, "metric-pending"]].map(([label, value, id]) => <View key={String(id)} testID={String(id)} style={styles.metric}><Text style={[styles.metricValue, id === "metric-unanswered" && ringing ? { color: colors.error } : null]}>{value ?? "…"}</Text><Text style={styles.metricLabel}>{label}</Text></View>)}
    </View>
    <Section title="Live alerts" />
    {(d?.alerts ?? []).length === 0 ? <Text style={styles.meta}>No open alerts.</Text> : null}
    {(d?.alerts ?? []).map((a) => <Card key={a.id} testID={`admin-alert-${a.id}`}>
      <Text style={styles.title}>{a.message}</Text>
      <Text style={styles.meta}>{a.kind.replace(/_/g, " ")} · {new Date(a.at).toLocaleTimeString()}</Text>
      <View style={styles.row}>
        <Btn label="Open" tone="ghost" style={styles.small} onPress={() => onOpen(a.kind === "approval" ? "approvals" : a.kind === "stale_location" ? "map" : "incidents")} testID={`admin-alert-open-${a.id}`} />
        <Btn label="Dismiss" tone="ghost" style={styles.small} onPress={() => void run(`/admin/alerts/${a.id}/resolve`, "POST")} testID={`admin-alert-dismiss-${a.id}`} />
      </View>
    </Card>)}
    <Section title="Change password" />
    <Card testID="change-password-card">
      {d?.must_change ? <Banner tone="warn" text="You are using the initial password. Please change it." /> : null}
      <TextInput testID="current-password-input" value={current} onChangeText={setCurrent} secureTextEntry placeholder="Current password" placeholderTextColor={colors.muted} style={styles.input} />
      <TextInput testID="new-password-input" value={next} onChangeText={setNext} secureTextEntry placeholder="New password (min 8)" placeholderTextColor={colors.muted} style={styles.input} />
      <Btn testID="change-password-button" label="Change password" icon="key" disabled={!current || next.length < 8} onPress={() => void changePassword()} />
      {error ? <Text style={[styles.meta, { color: colors.error }]}>{error}</Text> : null}
      {pwNote ? <Text style={styles.meta}>{pwNote}</Text> : null}
    </Card>
  </View>;
}
