import type { KeyboardEvent } from "react";

const target = (key: string, current: number, count: number, { rtl, vertical }: { rtl: boolean; vertical: boolean }): number | null => {
  const forward = rtl ? "ArrowLeft" : "ArrowRight", back = rtl ? "ArrowRight" : "ArrowLeft";
  if (key === forward || (vertical && key === "ArrowDown")) return (current + 1) % count;
  if (key === back || (vertical && key === "ArrowUp")) return (current - 1 + count) % count;
  if (key === "Home") return 0;
  return key === "End" ? count - 1 : null;
};

/** Arrow keys, Home and End choose among a row's buttons. Only radio buttons take the vertical arrows: over tabs they scroll. */
export function chooseWithArrows(event: KeyboardEvent<HTMLElement>): void {
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const current = buttons.indexOf((event.target as Element).closest("button") as HTMLButtonElement);
  if (current < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
  const next = target(event.key, current, buttons.length, {
    rtl: getComputedStyle(event.currentTarget).direction === "rtl",
    vertical: event.currentTarget.getAttribute("role") === "radiogroup",
  });
  if (next === null) return;
  event.preventDefault();
  buttons[next]!.focus();
  buttons[next]!.click();
}
