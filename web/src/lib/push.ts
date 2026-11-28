import { api } from "../api/client";

/**
 * Web Push, best effort. Permission is only ever requested from a tap
 * (first-run setup, a banner, or Settings), never on page load.
 *
 * on          this browser is subscribed and the server knows it
 * off         push is possible but not turned on yet
 * denied      the user blocked notifications for this site
 * unsupported this browser has no service workers / Push API
 * insecure    the page is not on HTTPS or localhost, so the browser will not allow push
 * server_off  the server has no VAPID keys
 */
export type PushState = "on" | "off" | "denied" | "unsupported" | "insecure" | "server_off";

export function pushCapability(): "ok" | "unsupported" | "insecure" {
  if (typeof window === "undefined") return "unsupported";
  if (!window.isSecureContext) return "insecure";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ok";
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(sub: PushSubscription, key: Uint8Array): boolean {
  const k = sub.options?.applicationServerKey;
  if (!k) return false;
  const a = new Uint8Array(k);
  return a.length === key.length && a.every((v, i) => v === key[i]);
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  return reg;
}

async function serverKey(): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const { publicKey } = await api<{ publicKey: string }>("/push/vapid-key");
    return urlBase64ToUint8Array(publicKey);
  } catch {
    return null;
  }
}

/** Subscribes (or re-uses this browser's subscription) and tells the server. Assumes permission is granted. */
async function subscribeAndSave(): Promise<PushState> {
  const key = await serverKey();
  if (!key) return "server_off";
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    // The server's keys changed (e.g. a fresh DATA_DIR): the old subscription can never work.
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api("/push/subscribe", { method: "POST", body: sub.toJSON() });
  return "on";
}

export async function getPushState(): Promise<PushState> {
  const cap = pushCapability();
  if (cap !== "ok") return cap;
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    return sub ? "on" : "off";
  } catch {
    return "off";
  }
}

/** Call from a tap. Asks for permission (if needed), subscribes and saves. */
export async function enablePush(): Promise<PushState> {
  const cap = pushCapability();
  if (cap !== "ok") return cap;
  const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (perm === "denied") return "denied";
  if (perm !== "granted") return "off";
  try {
    return await subscribeAndSave();
  } catch (err) {
    console.warn("[heed] push subscribe failed", err);
    return "off";
  }
}

/** Turns push off for this browser and this account. */
export async function disablePush(): Promise<PushState> {
  if (pushCapability() !== "ok") return pushCapability() as PushState;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api("/push/subscribe", { method: "DELETE", body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe().catch(() => false);
  }
  return Notification.permission === "denied" ? "denied" : "off";
}

/**
 * After sign-in or a reload: if permission was already granted, make sure this
 * browser's subscription is registered for the signed-in account. No prompt.
 */
export async function syncPush(): Promise<void> {
  if (pushCapability() !== "ok" || Notification.permission !== "granted") return;
  try {
    await subscribeAndSave();
  } catch (err) {
    console.warn("[heed] push sync failed", err);
  }
}

/** On logout: stop sending this account's reminders to this browser (the browser keeps its permission). */
export async function forgetPushOnLogout(): Promise<void> {
  if (pushCapability() !== "ok") return;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await api("/push/subscribe", { method: "DELETE", body: { endpoint: sub.endpoint } });
  } catch {
    /* already gone */
  }
}

export const PUSH_OFF_MESSAGE = "Notifications are off. You will see reminders when you open Heed.";

export function pushReason(state: PushState): string | null {
  switch (state) {
    case "denied":
      return "Notifications are blocked for this site. To allow them, tap the lock icon in the address bar.";
    case "unsupported":
      return "This browser does not support push notifications.";
    case "insecure":
      return `Push needs HTTPS or localhost. This address (${typeof location !== "undefined" ? location.origin : "plain HTTP"}) cannot receive push notifications.`;
    case "server_off":
      return "Push is not available on this server.";
    default:
      return null;
  }
}
