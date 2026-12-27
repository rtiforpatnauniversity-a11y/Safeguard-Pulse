import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { Platform } from "react-native";

let current: AudioPlayer | null = null;
let queueId = 0;

// Free voice: browser speech on web; on phones, short audio clips from the free Google voice service.
function chunks(text: string): string[] {
  const parts: string[] = [];
  for (const sentence of text.split(/(?<=[.।!?])\s+/)) {
    let rest = sentence.trim();
    while (rest.length > 180) { const cut = rest.lastIndexOf(" ", 180); parts.push(rest.slice(0, cut > 0 ? cut : 180)); rest = rest.slice(cut > 0 ? cut + 1 : 180); }
    if (rest) parts.push(rest);
  }
  return parts;
}

export function stopSpeaking() {
  queueId += 1;
  current?.remove();
  current = null;
  if (Platform.OS === "web") (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis?.cancel();
}

export async function speak(text: string, lang: "en" | "hi"): Promise<void> {
  stopSpeaking();
  if (Platform.OS === "web") {
    const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
    if (!synth) throw new Error("Voice not supported in this browser");
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "hi" ? "hi-IN" : "en-IN";
    synth.speak(utter);
    return;
  }
  const id = queueId;
  await setAudioModeAsync({ playsInSilentMode: true });
  for (const part of chunks(text)) {
    if (id !== queueId) return;
    const player = createAudioPlayer({ uri: `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(part)}` });
    current = player;
    await new Promise<void>((resolve) => {
      const sub = player.addListener("playbackStatusUpdate", (status) => { if (status.didJustFinish) { sub.remove(); resolve(); } });
      setTimeout(resolve, 20000);
      player.play();
    });
    player.remove();
    if (current === player) current = null;
  }
}
