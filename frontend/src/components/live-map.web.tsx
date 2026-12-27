import { createElement, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { MAP_HTML, type MapData } from "@/src/components/map-html";

type Props = { data: MapData; height?: number; onPinMove?: (lat: number, lng: number) => void; testID?: string };

// Web build: the same Leaflet document inside an iframe, talking over postMessage.
export function LiveMap({ data, height = 260, onPinMove, testID }: Props) {
  const frame = useRef<{ contentWindow: Window | null } | null>(null);
  const ready = useRef(false);
  const latest = useRef(data);
  latest.current = data;
  const pinRef = useRef(onPinMove);
  pinRef.current = onPinMove;
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || typeof event.data !== "string") return;
      const msg = JSON.parse(event.data);
      if (msg.type === "ready") {
        ready.current = true;
        frame.current?.contentWindow?.postMessage(latest.current, "*");
      }
      if (msg.type === "pin") pinRef.current?.(msg.lat, msg.lng);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, []);
  const json = JSON.stringify(data);
  useEffect(() => {
    if (ready.current) frame.current?.contentWindow?.postMessage(JSON.parse(json), "*");
  }, [json]);
  return <View testID={testID} style={[styles.wrap, { height }]}>{createElement("iframe", { ref: frame, srcDoc: MAP_HTML, title: "map", style: { border: 0, width: "100%", height: "100%" } })}</View>;
}

const styles = StyleSheet.create({ wrap: { borderRadius: 16, overflow: "hidden" } });
