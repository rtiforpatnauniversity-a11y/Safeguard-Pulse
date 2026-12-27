import { useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { storage } from "@/src/utils/storage";
import { colors } from "@/src/theme";

export type Lang = "en" | "hi";
const KEY = "app_lang";
let lang: Lang = "en";
const listeners = new Set<() => void>();
void storage.getItem(KEY, "en" as string).then((v) => { if (v === "hi") { lang = "hi"; listeners.forEach((l) => l()); } });

export function setLang(next: Lang) {
  lang = next;
  void storage.setItem(KEY, next);
  listeners.forEach((l) => l());
}

const EN = {
  report_accident: "Report Accident", report_sub: "Calls {n} + alerts ambulances", call: "Call {n}", track: "Track my report",
  first_aid: "First aid", volunteer: "Volunteer", partner: "Ambulance / Hospital", terms: "Public terms & privacy",
  samaritan: "India protects Good Samaritans. You cannot be forced to give your name or pay. Help without fear.",
  report_title: "Report accident", step: "STEP 1 · MANDATORY", call_now: "Call {n} now", parallel: "Alerts to ambulances and hospitals go out at the same time. They do not wait for this call.",
  locating: "Finding your location…", alerting: "Alerting nearby ambulances…", send_error: "{e}. Try again, or send your location by SMS.",
  gps_blocked: "Location is off. Move the red pin to the accident spot or type a landmark.", gps_failed: "GPS not found. Move the red pin or type a landmark.",
  open_settings: "Turn on location in Settings", landmark: "Landmark, e.g. near Metro pillar 112", send_alert: "Send alert", sms_location: "Send location by SMS",
  your_report: "Your report", did_answer: "Did {n} answer?", yes: "Yes", no: "No", no_answer: "No answer", try_other: "Try another way", retry: "Retry {n}", sms_short: "Send location SMS",
  ask_again: "Did {n} answer? Tap to tell us", weak: "Weak internet. Retrying…",
  st_searching: "Searching for an ambulance", st_assigned: "Ambulance accepted", st_arrived: "Ambulance at the spot", st_picked_up: "Patient picked up", st_reached: "Reached hospital", st_closed: "Closed", st_false: "Marked as false report", st_merged: "Merged with another report",
  searching: "Alerted {c} ambulance(s). Waiting for one to accept…", no_amb: "No ambulance has accepted yet. Searching wider. Call {n} too.",
  hospital: "Hospital", confirmed: "Confirmed", not_confirmed: "NOT CONFIRMED", call_short: "Call", eta: "ETA {m} min",
  help: "Help responders (optional)", phone: "Your phone number", phone_saved: "Phone saved ✓ (change)", injured: "Number injured", injured_n: "Injured: {c}",
  conscious: "Conscious?", breathing: "Breathing?", bleeding: "Heavy bleeding?", share: "Share details", camera: "Camera", gallery: "Gallery", photos: "{c} photo(s) shared",
  camera_settings: "Allow camera in Settings", camera_denied: "Camera not allowed. You can pick from gallery instead.", details_shared: "Details shared with responders.", photo_shared: "Photo shared.",
  first_aid_steps: "First aid steps", timeline: "Timeline", samaritan_short: "India protects Good Samaritans. You cannot be forced to give your name or pay.",
};
const HI: typeof EN = {
  report_accident: "दुर्घटना रिपोर्ट करें", report_sub: "{n} पर कॉल + एम्बुलेंस को अलर्ट", call: "{n} पर कॉल", track: "मेरी रिपोर्ट देखें",
  first_aid: "प्राथमिक उपचार", volunteer: "स्वयंसेवक", partner: "एम्बुलेंस / अस्पताल", terms: "शर्तें और गोपनीयता",
  samaritan: "भारत में मदद करने वालों (गुड समैरिटन) को कानूनी सुरक्षा है। आपसे नाम या पैसे नहीं माँगे जा सकते। बिना डर मदद करें।",
  report_title: "दुर्घटना रिपोर्ट", step: "चरण 1 · ज़रूरी", call_now: "अभी {n} पर कॉल करें", parallel: "एम्बुलेंस और अस्पताल को अलर्ट साथ-साथ भेजा जा रहा है। यह कॉल का इंतज़ार नहीं करता।",
  locating: "आपकी लोकेशन ढूँढ रहे हैं…", alerting: "पास की एम्बुलेंस को अलर्ट भेज रहे हैं…", send_error: "{e}। फिर कोशिश करें या SMS से लोकेशन भेजें।",
  gps_blocked: "लोकेशन बंद है। लाल पिन को दुर्घटना की जगह पर ले जाएँ या पास की जगह लिखें।", gps_failed: "GPS नहीं मिला। लाल पिन हिलाएँ या पास की जगह लिखें।",
  open_settings: "सेटिंग्स में लोकेशन चालू करें", landmark: "पास की जगह, जैसे मेट्रो पिलर 112", send_alert: "अलर्ट भेजें", sms_location: "SMS से लोकेशन भेजें",
  your_report: "आपकी रिपोर्ट", did_answer: "क्या {n} ने जवाब दिया?", yes: "हाँ", no: "नहीं", no_answer: "जवाब नहीं", try_other: "दूसरा तरीका आज़माएँ", retry: "फिर {n}", sms_short: "लोकेशन SMS भेजें",
  ask_again: "क्या {n} ने जवाब दिया? बताने के लिए दबाएँ", weak: "इंटरनेट कमज़ोर है। फिर कोशिश कर रहे हैं…",
  st_searching: "एम्बुलेंस ढूँढ रहे हैं", st_assigned: "एम्बुलेंस ने स्वीकार किया", st_arrived: "एम्बुलेंस पहुँच गई", st_picked_up: "मरीज़ को उठा लिया", st_reached: "अस्पताल पहुँचे", st_closed: "बंद", st_false: "झूठी रिपोर्ट", st_merged: "दूसरी रिपोर्ट में जोड़ा गया",
  searching: "{c} एम्बुलेंस को अलर्ट भेजा। किसी के स्वीकार करने का इंतज़ार…", no_amb: "अभी तक किसी एम्बुलेंस ने स्वीकार नहीं किया। दूर तक ढूँढ रहे हैं। {n} पर भी कॉल करें।",
  hospital: "अस्पताल", confirmed: "पक्का", not_confirmed: "पक्का नहीं", call_short: "कॉल", eta: "{m} मिनट में",
  help: "मदद करने वालों को जानकारी दें (वैकल्पिक)", phone: "आपका फ़ोन नंबर", phone_saved: "फ़ोन सेव ✓ (बदलें)", injured: "कितने घायल", injured_n: "घायल: {c}",
  conscious: "होश में है?", breathing: "साँस ले रहा है?", bleeding: "ज़्यादा खून बह रहा है?", share: "जानकारी भेजें", camera: "कैमरा", gallery: "गैलरी", photos: "{c} फ़ोटो भेजी गईं",
  camera_settings: "सेटिंग्स में कैमरा चालू करें", camera_denied: "कैमरा की अनुमति नहीं है। गैलरी से चुनें।", details_shared: "जानकारी भेज दी गई।", photo_shared: "फ़ोटो भेज दी गई।",
  first_aid_steps: "प्राथमिक उपचार के कदम", timeline: "समय-रेखा", samaritan_short: "भारत में मदद करने वालों को कानूनी सुरक्षा है। आपसे नाम या पैसे नहीं माँगे जा सकते।",
};
export type TKey = keyof typeof EN;

export function useT() {
  const current = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => lang, () => lang);
  const t = (key: TKey, vars: Record<string, string | number> = {}) => (current === "hi" ? HI : EN)[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
  return { t, lang: current };
}

/** One-tap English / हिन्दी switch for public screens. */
export function LangToggle() {
  const { lang: current } = useT();
  return <View style={styles.row}>{(["en", "hi"] as const).map((l) => <Pressable key={l} testID={`app-lang-${l}`} accessibilityLabel={l === "en" ? "English" : "Hindi"} onPress={() => setLang(l)} style={[styles.btn, current === l && styles.on]}><Text style={[styles.text, current === l && styles.textOn]}>{l === "en" ? "EN" : "हि"}</Text></Pressable>)}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 6 },
  btn: { minWidth: 44, minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSecondary },
  on: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  text: { fontWeight: "800", color: colors.onSurfaceSecondary },
  textOn: { color: colors.onBrandPrimary },
});
