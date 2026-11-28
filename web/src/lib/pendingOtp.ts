import type { OtpIssued } from "../api/client";

/**
 * The OTP request in progress, kept in sessionStorage so a refresh on the
 * code screen does not lose it. `offsetMs` converts server times to local ones.
 */
export interface PendingOtp extends OtpIssued {
  offsetMs: number;
}

const KEY = "heed.pendingOtp";

export function savePendingOtp(issued: OtpIssued): PendingOtp {
  const pending = { ...issued, offsetMs: Date.now() - issued.serverNow };
  sessionStorage.setItem(KEY, JSON.stringify(pending));
  return pending;
}

export function loadPendingOtp(): PendingOtp | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PendingOtp) : null;
  } catch {
    return null;
  }
}

export function clearPendingOtp(): void {
  sessionStorage.removeItem(KEY);
}
