import { t } from "../i18n";
/**
 * Invites go through the user's own share sheet or clipboard. Heed never sends
 * an SMS. The result says exactly what happened.
 */
export type InviteResult =
  | { kind: "shared" }
  | { kind: "cancelled" }
  | { kind: "copied" }
  | { kind: "manual"; text: string };

export function inviteText(): string {
  return t("contacts.inviteText", { url: window.location.origin });
}

export async function invite(): Promise<InviteResult> {
  const text = inviteText();
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: t("contacts.inviteTitle"), text });
      return { kind: "shared" };
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return { kind: "cancelled" };
      // Fall through to copying.
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return { kind: "copied" };
  } catch {
    return { kind: "manual", text };
  }
}
