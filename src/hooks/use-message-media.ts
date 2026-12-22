import { useCallback, useEffect, useRef, useState } from "react";

export type MediaLoader = (signal: AbortSignal) => Promise<Blob | string>;

/** Fetches a message's video or sound when asked: a link is played as it is, bytes through an object URL. */
export function useMessageMedia(loader: MediaLoader, unavailable: string) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  const request = useRef<AbortController | null>(null);
  const latest = useRef(loader);
  latest.current = loader;
  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);
  useEffect(() => () => { if (src?.startsWith("blob:")) URL.revokeObjectURL(src); }, [src]);

  const load = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    setSrc(null);
    try {
      const source = await latest.current(controller.signal);
      if (!controller.signal.aborted) setSrc(typeof source === "string" ? source : URL.createObjectURL(source));
    } catch (reason) {
      if (controller.signal.aborted) return;
      setError({
        message: reason instanceof Error ? reason.message : unavailable,
        retryable: (reason as { code?: unknown } | null)?.code !== "file_too_large",
      });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [unavailable]);
  /** The element could not play what arrived. */
  const fail = useCallback(() => {
    setSrc(null);
    setError({ message: unavailable, retryable: true });
  }, [unavailable]);
  return { src, loading, error, load, fail };
}
