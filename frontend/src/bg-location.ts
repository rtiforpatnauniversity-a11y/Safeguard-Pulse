import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { api } from "@/src/api";
import { getPartnerToken } from "@/src/session";

export const BG_LOCATION_TASK = "ambulance-duty-location";

// Background duty tracking: runs while the screen is off on Android/iOS builds (not in Expo Go or web).
if (Platform.OS !== "web") {
  TaskManager.defineTask(BG_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const { locations } = data as { locations: Location.LocationObject[] };
    const last = locations[locations.length - 1];
    const token = await getPartnerToken();
    if (!last || !token) return;
    await api("/amb/location", { method: "POST", token, body: { lat: last.coords.latitude, lng: last.coords.longitude }, retries: 0 }).catch(() => undefined);
  });
}

/** Returns true when background tracking started; false means only foreground updates are active. */
export async function startBackgroundDuty(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const bg = await Location.getBackgroundPermissionsAsync();
    if (bg.status !== "granted") {
      if (!bg.canAskAgain) return false;
      const asked = await Location.requestBackgroundPermissionsAsync();
      if (asked.status !== "granted") return false;
    }
    if (await Location.hasStartedLocationUpdatesAsync(BG_LOCATION_TASK)) return true;
    await Location.startLocationUpdatesAsync(BG_LOCATION_TASK, { accuracy: Location.Accuracy.High, timeInterval: 15000, distanceInterval: 20, showsBackgroundLocationIndicator: true, foregroundService: { notificationTitle: "On duty", notificationBody: "Sharing location for accident alerts" } });
    return true;
  } catch {
    return false;
  }
}

export async function stopBackgroundDuty(): Promise<void> {
  if (Platform.OS === "web") return;
  try { if (await Location.hasStartedLocationUpdatesAsync(BG_LOCATION_TASK)) await Location.stopLocationUpdatesAsync(BG_LOCATION_TASK); } catch { /* not running */ }
}
