import { useEffect, useState } from "react";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";

/** Whether ⌘ (Ctrl elsewhere) alone has been down for `delay` ms. Another key, letting go or leaving the window ends it. */
export function useModifierHeld(delay = 500): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const modifier = isMacPlatform() ? "Meta" : "Control";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      clearTimeout(timer);
      setHeld(false);
    };
    const down = (event: KeyboardEvent) => {
      if (event.repeat && event.key === modifier) return;
      end();
      const alone = event.key === modifier && !event.shiftKey && !event.altKey && (modifier === "Meta" ? !event.ctrlKey : !event.metaKey);
      if (alone) timer = setTimeout(() => setHeld(true), delay);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", end, true);
    window.addEventListener("blur", end);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", end, true);
      window.removeEventListener("blur", end);
    };
  }, [delay]);
  return held;
}
