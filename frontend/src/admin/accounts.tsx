import { Image } from "expo-image";
import { useState } from "react";
import { Linking, ScrollView, Text, TextInput, View } from "react-native";
import { fileUrl } from "@/src/api";
import { useAdmin, useAdminAction, useAdminStyles, type AdminProps } from "@/src/admin/common";
import { Chips } from "@/src/components/chips";
import { Banner, Btn, Card, Pill } from "@/src/components/ui";
import type { Account } from "@/src/partner/use-partner";
import { useTheme } from "@/src/theme";

function AccountCard({ a, token, mode }: { a: Account & { suspended?: boolean; is_demo?: boolean }; token: string; mode: "approvals" | "accounts" }) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const { run, error } = useAdminAction(token);
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(a.name);
  const [phone, setPhone] = useState(a.phone);
  return <Card testID={`account-${a.id}`}>
    <View style={styles.row}><Text style={[styles.title, styles.flex]}>{a.name}</Text><Pill label={a.kind} tone="brand" /><Pill testID={`account-approval-${a.id}`} label={a.suspended ? "suspended" : a.approval} tone={a.suspended ? "bad" : a.approval === "approved" ? "good" : a.approval === "rejected" ? "bad" : "warn"} />{a.is_demo ? <Pill label="demo" /> : null}</View>
    <Text style={styles.meta}>{a.email} · {a.phone}</Text>
    {a.kind === "ambulance" ? <Text style={styles.meta}>{a.amb_type} · {a.vehicle_no} · licence {a.licence_no} · {(a.equipment ?? []).join(", ")}</Text> : <Text style={styles.meta}>{a.address} · {(a.facilities ?? []).join(", ")}</Text>}
    {a.reject_reason ? <Text style={[styles.meta, { color: colors.error }]}>Rejected: {a.reject_reason}</Text> : null}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {a.documents.length === 0 ? <Text style={styles.meta}>No documents uploaded</Text> : a.documents.map((d) => <View key={d.id}><Image source={{ uri: fileUrl(d.path, token) }} style={styles.thumb} contentFit="cover" /><Btn testID={`open-doc-${d.id}`} label="Open" tone="ghost" style={styles.small} onPress={() => void Linking.openURL(fileUrl(d.path, token))} /></View>)}
    </ScrollView>
    {mode === "approvals" ? <>
      <TextInput testID={`reject-reason-${a.id}`} value={reason} onChangeText={setReason} placeholder="Reason if rejecting (e.g. blurred licence)" placeholderTextColor={colors.muted} style={styles.input} />
      <View style={styles.row}>
        <Btn testID={`approve-${a.id}`} label="Approve" icon="checkmark" tone="success" style={styles.flex} onPress={() => void run(`/admin/accounts/${a.id}`, "PATCH", { approval: "approved" })} />
        <Btn testID={`reject-${a.id}`} label="Reject" icon="close" tone="danger" style={styles.flex} disabled={reason.length < 3} onPress={() => void run(`/admin/accounts/${a.id}`, "PATCH", { approval: "rejected", reject_reason: reason })} />
      </View>
    </> : <>
      {editing ? <>
        <TextInput testID={`edit-name-${a.id}`} value={name} onChangeText={setName} style={styles.input} placeholderTextColor={colors.muted} />
        <TextInput testID={`edit-phone-${a.id}`} value={phone} onChangeText={setPhone} style={styles.input} placeholderTextColor={colors.muted} />
        <Btn testID={`save-account-${a.id}`} label="Save" icon="save" onPress={() => void run(`/admin/accounts/${a.id}`, "PATCH", { name, phone }).then(() => setEditing(false))} />
      </> : null}
      <View style={styles.row}>
        <Btn testID={`edit-account-${a.id}`} label="Edit" tone="ghost" style={styles.small} onPress={() => setEditing((v) => !v)} />
        <Btn testID={`suspend-${a.id}`} label={a.suspended ? "Reactivate" : "Suspend"} tone="ghost" style={styles.small} onPress={() => void run(`/admin/accounts/${a.id}`, "PATCH", { suspended: !a.suspended })} />
        <Btn testID={`call-account-${a.id}`} label="Call" icon="call" tone="ghost" style={styles.small} onPress={() => void Linking.openURL(`tel:${a.phone}`)} />
        <Btn testID={`delete-account-${a.id}`} label="Delete" tone="danger" style={styles.small} onPress={() => void run(`/admin/accounts/${a.id}`, "DELETE")} />
      </View>
    </>}
    {error ? <Banner tone="bad" text={error} /> : null}
  </Card>;
}

export function AdminApprovals({ token }: AdminProps) {
  const styles = useAdminStyles();
  const list = useAdmin<Account[]>(token, "/admin/accounts?approval=pending", 8000);
  return <View style={styles.content}>
    <Text style={styles.meta}>Check documents. Approve, or reject with a reason so they can upload again.</Text>
    {(list.data ?? []).length === 0 ? <Text testID="no-pending" style={styles.meta}>No pending registrations.</Text> : null}
    {(list.data ?? []).map((a) => <AccountCard key={a.id} a={a} token={token} mode="approvals" />)}
  </View>;
}

export function AdminAccounts({ token }: AdminProps) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const list = useAdmin<Account[]>(token, `/admin/accounts?q=${encodeURIComponent(q)}${kind === "all" ? "" : `&kind=${kind}`}`);
  return <View style={styles.content}>
    <TextInput testID="accounts-search" value={q} onChangeText={setQ} placeholder="Search name, email, vehicle" placeholderTextColor={colors.muted} style={styles.input} />
    <Chips testID="accounts-kind" options={["all", "ambulance", "hospital"]} value={[kind]} onToggle={setKind} />
    {(list.data ?? []).map((a) => <AccountCard key={a.id} a={a} token={token} mode="accounts" />)}
  </View>;
}
