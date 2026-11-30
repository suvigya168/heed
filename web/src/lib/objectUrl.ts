import { useEffect, useState } from "react";

/**
 * A blob: URL owned by the component that calls this hook. It is created for
 * `blob`, and revoked when the blob changes or the component unmounts, never
 * earlier.
 *
 * Use it whenever a screen plays a blob that another component created. The
 * Recorder revokes its own preview URL when it unmounts, so a later screen
 * (Review & Schedule) that reused that URL would hand the player a dead link,
 * and Chrome reports "This recording could not be played".
 */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const own = URL.createObjectURL(blob);
    setUrl(own);
    return () => URL.revokeObjectURL(own);
  }, [blob]);
  return url;
}
