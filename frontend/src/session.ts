import { storage } from "@/src/utils/storage";

const PARTNER_KEY = "partner_token";
const ADMIN_KEY = "admin_token";
const DEVICE_KEY = "device_id";

export const getPartnerToken = () => storage.secureGet(PARTNER_KEY, "") as Promise<string | null>;
export const setPartnerToken = (token: string) => storage.secureSet(PARTNER_KEY, token);
export const clearPartnerToken = () => storage.secureRemove(PARTNER_KEY);
export const getAdminToken = () => storage.secureGet(ADMIN_KEY, "") as Promise<string | null>;
export const setAdminToken = (token: string) => storage.secureSet(ADMIN_KEY, token);
export const clearAdminToken = () => storage.secureRemove(ADMIN_KEY);

/** Anonymous per-device id so the public can report without login and still track their report. */
export async function getDeviceId(): Promise<string> {
  const existing = await storage.getItem(DEVICE_KEY, "");
  if (existing) return String(existing);
  const id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await storage.setItem(DEVICE_KEY, id);
  return id;
}

export const lastIncidentKey = "last_incident";
