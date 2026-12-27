type Person = { name: string; phone: string; vehicle_no?: string; lat: number | null; lng: number | null; distance_km: number | null; eta_min: number | null };

export type Track = { id: string; status: string; lat: number; lng: number; landmark: string; warnings: string[]; call112: string | null; injured: number | null; conscious: boolean | null; breathing: boolean | null; bleeding: boolean | null; timeline: { at: string; text: string }[]; photo_count: number; has_phone: boolean; alerted_ambulances: number; ambulance: Person | null; hospital: (Person & { confirmed: boolean; address: string }) | null; drill: boolean };

export const STATUS_TEXT: Record<string, string> = { searching: "Searching for an ambulance", assigned: "Ambulance accepted", arrived: "Ambulance at the spot", picked_up: "Patient picked up", reached: "Reached hospital", closed: "Closed", false: "Marked as false report", merged: "Merged with another report" };
