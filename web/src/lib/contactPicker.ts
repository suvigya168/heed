/**
 * Contact Picker API (Android Chrome). The user chooses contacts in the system
 * sheet; only those are handed to the page. Nothing is read in the background.
 */
interface PickedContact {
  name?: string[];
  tel?: string[];
}

interface ContactsManager {
  select(props: ("name" | "tel")[], opts?: { multiple?: boolean }): Promise<PickedContact[]>;
  getProperties?(): Promise<string[]>;
}

function manager(): ContactsManager | null {
  const nav = navigator as Navigator & { contacts?: ContactsManager };
  return "contacts" in navigator && nav.contacts && "ContactsManager" in window ? nav.contacts : null;
}

export function contactPickerSupported(): boolean {
  return manager() !== null && window.isSecureContext;
}

export interface Candidate {
  name: string;
  phone: string;
}

/** One candidate per picked number. Throws only for real failures; cancelling returns []. */
export async function pickContacts(): Promise<Candidate[]> {
  const m = manager();
  if (!m) throw new Error("This browser cannot share contacts with web apps.");
  let picked: PickedContact[];
  try {
    picked = await m.select(["name", "tel"], { multiple: true });
  } catch (err) {
    if ((err as DOMException)?.name === "AbortError") return [];
    throw new Error("Could not open your contacts. You can add numbers by hand instead.");
  }
  const out: Candidate[] = [];
  for (const c of picked) {
    const name = (c.name?.[0] ?? "").trim();
    for (const tel of new Set((c.tel ?? []).map((t) => t.trim()).filter(Boolean))) {
      out.push({ name, phone: tel });
    }
  }
  return out.slice(0, 100);
}
