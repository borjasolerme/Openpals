import { useCallback, useEffect, useRef, useState } from "react";

/** A count that goes up each time a rename is asked for: from a menu elsewhere (`outside` changes to another number, 0
 * being none) or here, with the function returned. */
export function useRenameRequest(outside = 0): [request: number, ask: () => void] {
  const [request, setRequest] = useState(0);
  const handled = useRef(outside);
  const ask = useCallback(() => setRequest((count) => count + 1), []);
  useEffect(() => {
    if (outside === handled.current) return;
    handled.current = outside;
    if (outside) ask();
  }, [outside, ask]);
  return [request, ask];
}
