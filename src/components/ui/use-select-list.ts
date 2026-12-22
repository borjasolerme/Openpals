import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import { TYPEAHEAD_RESET_MS, isTypeaheadKey, typeaheadMatch, typeaheadText, type Typeahead } from "@/lib/menu-keys";
import { useMenuMotion } from "../MenuMotion";
import type { SelectListProps } from "./SelectList";

const PAGE = 10;

/** Our list needs the top layer to clear dialogs and scroll areas; a finger is better served by the system's picker. */
function drawsOwnList(): boolean {
  return typeof HTMLElement.prototype.showPopover === "function" && !window.matchMedia("(pointer: coarse)").matches;
}

export const optionLabel = (option: HTMLOptionElement) => option.label || option.text;

export const optionDisabled = (option: HTMLOptionElement) =>
  option.disabled || (option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled);

function choose(select: HTMLSelectElement, option: HTMLOptionElement) {
  if (option.selected || !select.contains(option)) return;
  option.selected = true;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Opens our own list for a `<select>` that keeps the focus, with the keys a native one answers to. */
export function useSelectList(selectRef: RefObject<HTMLSelectElement | null>) {
  const id = useId();
  const [options, setOptions] = useState<readonly HTMLOptionElement[]>([]);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const typed = useRef<Typeahead | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const motion = useMenuMotion(open);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (listRef.current?.contains(target) || selectRef.current?.contains(target));
    const onOutside = (event: Event) => { if (!inside(event.target)) close(); };
    window.addEventListener("pointerdown", onOutside, true);
    window.addEventListener("scroll", onOutside, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", onOutside, true);
      window.removeEventListener("scroll", onOutside, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [open, close, selectRef]);

  const show = (select: HTMLSelectElement) => {
    const shown = [...select.options].filter((option) => !option.hidden);
    typed.current = null;
    setOptions(shown);
    setAt(shown.findIndex((option) => option.selected));
    setOpen(true);
  };

  const pick = (option: HTMLOptionElement | undefined) => {
    close();
    if (option && !optionDisabled(option) && selectRef.current) choose(selectRef.current, option);
  };

  const step = (from: number, by: 1 | -1, count = 1) => {
    let next = from;
    for (let index = from + by; index >= 0 && index < options.length && count > 0; index += by) {
      if (optionDisabled(options[index]!)) continue;
      next = index;
      count--;
    }
    return next;
  };

  const move = (event: KeyboardEvent): number | null => {
    switch (event.key) {
      case "ArrowDown": return step(at, 1);
      case "ArrowUp": return step(at < 0 ? options.length : at, -1);
      case "PageDown": return step(at, 1, PAGE);
      case "PageUp": return step(at < 0 ? options.length : at, -1, PAGE);
      case "Home": return step(-1, 1);
      case "End": return step(options.length, -1);
    }
    if (!isTypeaheadKey(event) && !(event.key === " " && typed.current && event.timeStamp - typed.current.at < TYPEAHEAD_RESET_MS)) return null;
    typed.current = typeaheadText(typed.current, event.key, event.timeStamp);
    const found = typeaheadMatch(options.map((option) => optionDisabled(option) ? "" : optionLabel(option)), at, typed.current.text);
    return found ?? at;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLSelectElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (!open) {
      const opens = event.key === " " || event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "F4";
      if (!opens || event.ctrlKey || event.metaKey || !drawsOwnList()) return;
      event.preventDefault();
      show(event.currentTarget);
      return;
    }
    if (event.key === "Tab") return pick(options[at]);
    const next = move(event);
    if (next !== null) setAt(next);
    else if (event.key === "Enter" || event.key === " ") pick(options[at]);
    else if (event.key === "Escape" || event.key === "F4") close();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const onMouseDown = (event: MouseEvent<HTMLSelectElement>) => {
    if (event.button !== 0 || event.currentTarget.disabled || !drawsOwnList()) return;
    event.preventDefault();
    event.currentTarget.focus();
    if (open) close();
    else show(event.currentTarget);
  };

  const listProps: SelectListProps = { id, listRef, selectRef, options, at, onAt: setAt, onPick: pick, motion };
  return {
    shown: motion.shown,
    close,
    onKeyDown,
    onMouseDown,
    selectProps: open
      ? { "aria-expanded": true, "aria-controls": id, "aria-activedescendant": at >= 0 ? `${id}-${at}` : undefined } as const
      : undefined,
    listProps,
  };
}
