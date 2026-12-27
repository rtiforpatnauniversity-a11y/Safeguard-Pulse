import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { WebView as RNWebView, type WebViewMessageEvent } from "react-native-webview";

// The library typings clash with React 19 class types; the runtime component is fine.
const WebView = RNWebView as unknown as React.ComponentType<Record<string, unknown> & { ref?: React.Ref<WebViewHandle> }>;
type WebViewHandle = { injectJavaScript: (js: string) => void };
import { MAP_HTML, type MapData } from "@/src/components/map-html";

type Props = { data: MapData; height?: number; onPinMove?: (lat: number, lng: number) => void; testID?: string };

export function LiveMap({ data, height = 260, onPinMove, testID }: Props) {
  const ref = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  const json = JSON.stringify(data);
  useEffect(() => {
    if (ready.current) ref.current?.injectJavaScript(`window.update(${json});true;`);
  }, [json]);
  const onMessage = (event: WebViewMessageEvent) => {
    const msg = JSON.parse(event.nativeEvent.data);
    if (msg.type === "ready") {
      ready.current = true;
      ref.current?.injectJavaScript(`window.update(${json});true;`);
    }
    if (msg.type === "pin") onPinMove?.(msg.lat, msg.lng);
  };
  return <View testID={testID} style={[styles.wrap, { height }]}><WebView ref={ref} originWhitelist={["*"]} source={{ html: MAP_HTML }} onMessage={onMessage} style={styles.web} nestedScrollEnabled /></View>;
}

const styles = StyleSheet.create({ wrap: { borderRadius: 16, overflow: "hidden" }, web: { flex: 1 } });
