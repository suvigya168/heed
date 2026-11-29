import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

/** Loads public/sw.js with a fake worker scope and returns a function that fires one push event. */
function loadWorker(cachedText: object | null) {
  const listeners: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const store = new Map<string, Response>();
  if (cachedText) store.set("/__heed/notification-text.json", new Response(JSON.stringify(cachedText)));
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    registration: { showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }) },
    location: { origin: "http://localhost:8080" },
  };
  const caches = { open: async () => ({ match: async (url: string) => store.get(url)?.clone() }) };
  runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self, caches, URL, Response, console });

  return async (payload: object) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.push({ data: { json: () => payload }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    return shown.at(-1)!;
  };
}

const TAMIL = {
  lang: "ta-IN",
  voiceReminder: "குரல் நினைவூட்டல்",
  someone: "யாரோ",
  tap: "கேட்கத் தட்டவும்.",
  plain: "உங்களுக்கு ஒரு குரல் நினைவூட்டல் வந்துள்ளது. கேட்கத் தட்டவும்.",
  defaultTitles: ["Voice reminder", "आवाज रिमाइंडर", "குரல் நினைவூட்டல்"],
};

describe("service worker push notification", () => {
  it("uses the wording the page stored for the user's language", async () => {
    const push = loadWorker(TAMIL);
    const n = await push({ senderName: "Asha", title: "Pay the rent", attemptId: "a1", url: "/incoming/r/a1" });
    expect(n.title).toBe("Asha · குரல் நினைவூட்டல்");
    expect(n.options.body).toBe("“Pay the rent” · கேட்கத் தட்டவும்.");
    expect(n.options).toMatchObject({ lang: "ta-IN", dir: "auto", tag: "a1", data: { url: "/incoming/r/a1" } });
  });

  it("uses the plain wording for a default title in any language, and the local word for a nameless sender", async () => {
    const push = loadWorker(TAMIL);
    for (const title of ["", "Voice reminder", "आवाज रिमाइंडर"]) {
      const n = await push({ senderName: null, title });
      expect(n.title).toBe("யாரோ · குரல் நினைவூட்டல்");
      expect(n.options.body).toBe(TAMIL.plain);
    }
  });

  it("falls back to English when the page has not stored any wording", async () => {
    const push = loadWorker(null);
    const n = await push({ senderName: "Asha", title: "Voice reminder" });
    expect(n.title).toBe("Asha · Voice reminder");
    expect(n.options.body).toBe("You have a voice reminder. Tap to listen.");
  });
});

describe("Marathi push notification", () => {
  it("shows the Marathi wording from the dictionary, in Devanagari", async () => {
    const { tFor } = await import("../src/i18n");
    const mr = {
      lang: "mr-IN",
      voiceReminder: tFor("mr", "in.voiceReminder")!,
      someone: tFor("mr", "common.someone")!,
      tap: tFor("mr", "push.notifTap")!,
      plain: tFor("mr", "push.notifPlain")!,
      defaultTitles: ["Voice reminder", tFor("mr", "new.defaultTitle")!],
    };
    for (const s of [mr.voiceReminder, mr.someone, mr.tap, mr.plain]) expect(s).toMatch(/[ऀ-ॿ]/);
    const push = loadWorker(mr);
    const named = await push({ senderName: "Asha", title: "Pay the rent" });
    expect(named.title).toBe(`Asha · ${mr.voiceReminder}`);
    expect(named.options.body).toBe(`“Pay the rent” · ${mr.tap}`);
    expect(named.options.lang).toBe("mr-IN");
    const plain = await push({ senderName: null, title: tFor("mr", "new.defaultTitle") });
    expect(plain.title).toBe(`${mr.someone} · ${mr.voiceReminder}`);
    expect(plain.options.body).toBe(mr.plain);
  });
});
