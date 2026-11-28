import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

/** Lets a notification click steer an already-open Heed tab to the right reminder. */
export default function ServiceWorkerBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; url?: string } | null;
      if (data?.type !== "heed.open" || !data.url) return;
      const url = new URL(data.url, location.origin);
      if (url.origin === location.origin) navigate(url.pathname);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate]);
  return null;
}
