import { useEffect } from "react";

let holds = 0;

/** Keeps the page from reloading by itself until the returned function is called. */
export function holdPage(): () => void {
  let held = true;
  holds += 1;
  return () => {
    if (held) holds -= 1;
    held = false;
  };
}

/** Holds the page while `active`: a call, a recording, anything a reload would lose. */
export function usePageHold(active = true): void {
  useEffect(() => (active ? holdPage() : undefined), [active]);
}

export const pageHeld = (): boolean => holds > 0;
