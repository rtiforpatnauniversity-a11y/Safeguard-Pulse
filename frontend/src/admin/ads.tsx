import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { API_URL, upload } from "@/src/api";
import { useAdmin, useAdminAction, useAdminStyles, type AdminProps } from "@/src/admin/common";
import { Banner, Btn, Card, Pill, Section, Toggle } from "@/src/components/ui";
import { useTheme } from "@/src/theme";
import { useQueryClient } from "@tanstack/react-query";

type Ad = { id: string; title: string; link: string; order: number; start: string | null; end: string | null; active: boolean; image_path: string | null; views: number; taps: number; category: string };

function AdForm({ token, ad, onDone }: { token: string; ad?: Ad; onDone: () => void }) {
  const styles = useAdminStyles();
  const { colors } = useTheme();
  const { run, error } = useAdminAction(token);
  const [title, setTitle] = useState(ad?.title ?? "");
  const [link, setLink] = useState(ad?.link ?? "");
  const [order, setOrder] = useState(String(ad?.order ?? 1));
  const [start, setStart] = useState(ad?.start?.slice(0, 10) ?? "");
  const [end, setEnd] = useState(ad?.end?.slice(0, 10) ?? "");
  const [active, setActive] = useState(ad?.active ?? true);
  const save = async () => {
    const body = { title, link, order: Number(order) || 1, start: start ? `${start}T00:00:00+00:00` : null, end: end ? `${end}T23:59:59+00:00` : null, active, category: "general" };
    const res = await run(ad ? `/admin/ads/${ad.id}` : "/admin/ads", ad ? "PATCH" : "POST", body);
    if (res) onDone();
  };
  return <Card testID="ad-form">
    <TextInput testID="ad-title-input" value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={colors.muted} style={styles.input} />
    <TextInput testID="ad-link-input" value={link} onChangeText={setLink} placeholder="Link (https://…)" autoCapitalize="none" placeholderTextColor={colors.muted} style={styles.input} />
    <View style={styles.row}>
      <TextInput testID="ad-order-input" value={order} onChangeText={setOrder} keyboardType="number-pad" placeholder="Order" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} />
      <TextInput testID="ad-start-input" value={start} onChangeText={setStart} placeholder="Start YYYY-MM-DD" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} />
      <TextInput testID="ad-end-input" value={end} onChangeText={setEnd} placeholder="End YYYY-MM-DD" placeholderTextColor={colors.muted} style={[styles.input, styles.flex]} />
    </View>
    <Toggle testID="ad-active" label="Active" value={active} onChange={setActive} />
    {error ? <Banner testID="ad-error" tone="bad" text={error} /> : null}
    <Btn testID="ad-save-button" label={ad ? "Save ad" : "Create ad"} icon="save" disabled={!title} onPress={() => void save()} />
  </Card>;
}

export function AdminAds({ token }: AdminProps) {
  const styles = useAdminStyles();
  const qc = useQueryClient();
  const ads = useAdmin<Ad[]>(token, "/admin/ads");
  const { run } = useAdminAction(token);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const pickImage = async (ad: Ad) => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (result.canceled) return;
    const asset = result.assets[0];
    try { await upload(`/admin/ads/${ad.id}/image`, { uri: asset.uri, name: asset.fileName || "ad.jpg", mimeType: asset.mimeType || "image/jpeg" }, { token }); setNote("Image uploaded."); await qc.invalidateQueries({ queryKey: ["admin"] }); } catch (err) { setNote(err instanceof Error ? err.message : "Upload failed"); }
  };
  const activeCount = (ads.data ?? []).filter((a) => a.active).length;
  return <View style={styles.content}>
    <Text style={styles.meta}>Own ads only, slim banner on the public home. Max 5 active, they slide one by one. No loan, gambling or misleading medical ads.</Text>
    <Pill testID="active-ads-count" label={`${activeCount}/5 active`} tone={activeCount >= 5 ? "warn" : "brand"} />
    {creating ? <AdForm token={token} onDone={() => setCreating(false)} /> : <Btn testID="new-ad-button" label="New ad" icon="add" onPress={() => setCreating(true)} />}
    {note ? <Text style={styles.meta}>{note}</Text> : null}
    <Section title="Ads" />
    {(ads.data ?? []).map((ad) => <Card key={ad.id} testID={`ad-${ad.id}`}>
      {ad.image_path ? <Image source={{ uri: `${API_URL}/api/public/ads/${ad.id}/image` }} style={{ height: 56, borderRadius: 10 }} contentFit="cover" /> : <Banner tone="warn" text="Upload an image - ads without an image are not shown." />}
      <View style={styles.row}><Text style={[styles.title, styles.flex]}>#{ad.order} {ad.title}</Text><Pill label={ad.active ? "on" : "off"} tone={ad.active ? "good" : "neutral"} /></View>
      <Text style={styles.meta}>{ad.views} views · {ad.taps} taps · {ad.start?.slice(0, 10) ?? "any"} → {ad.end?.slice(0, 10) ?? "any"}</Text>
      <View style={styles.row}>
        <Btn testID={`ad-image-${ad.id}`} label="Image" icon="image" tone="ghost" style={styles.small} onPress={() => void pickImage(ad)} />
        <Btn testID={`ad-toggle-${ad.id}`} label={ad.active ? "Turn off" : "Turn on"} tone="ghost" style={styles.small} onPress={() => void run(`/admin/ads/${ad.id}`, "PATCH", { ...ad, active: !ad.active })} />
        <Btn testID={`ad-edit-${ad.id}`} label="Edit" tone="ghost" style={styles.small} onPress={() => setEditing(editing === ad.id ? null : ad.id)} />
        <Btn testID={`ad-delete-${ad.id}`} label="Delete" tone="danger" style={styles.small} onPress={() => void run(`/admin/ads/${ad.id}`, "DELETE")} />
      </View>
      {editing === ad.id ? <AdForm token={token} ad={ad} onDone={() => setEditing(null)} /> : null}
    </Card>)}
  </View>;
}
