import { useState } from "react";
import { api } from "@/state/store";
import { toastError } from "./toast";

/** Asks for a summary of the older messages now, one request at a time. */
export function useCompact(): { pending: boolean; compact: (path: string, body?: unknown) => void } {
  const [pending, setPending] = useState(false);
  const compact = (path: string, body: unknown = {}) => {
    if (pending) return;
    setPending(true);
    void api(path, { method: "POST", body: JSON.stringify(body) }).catch(toastError).finally(() => setPending(false));
  };
  return { pending, compact };
}
