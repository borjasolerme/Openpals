import { Fragment, useLayoutEffect, useState, type RefObject } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { isRtl, placeFloating, viewportSize, type Placement } from "@/lib/floating";
import type { MenuMotion } from "../MenuMotion";
import { MENU_HEADING, MENU_SHEET } from "../menu-recipe";
import { optionDisabled, optionLabel } from "./use-select-list";

const GAP = 4;
const MIN_WIDTH = 200;

export interface SelectListProps {
  id: string;
  listRef: RefObject<HTMLDivElement | null>;
  selectRef: RefObject<HTMLSelectElement | null>;
  options: readonly HTMLOptionElement[];
  /** The option the keys and the pointer are on. */
  at: number;
  onAt: (index: number) => void;
  onPick: (option: HTMLOptionElement) => void;
  motion: MenuMotion;
}

const groupOf = (option: HTMLOptionElement | undefined) =>
  option?.parentElement instanceof HTMLOptGroupElement ? option.parentElement : null;

export function SelectList({ id, listRef, selectRef, options, at, onAt, onPick, motion }: SelectListProps) {
  const [placement, setPlacement] = useState<(Placement & { minWidth: number }) | null>(null);
  useLayoutEffect(() => {
    const list = listRef.current, select = selectRef.current;
    if (!list || !select) return;
    list.showPopover();
    const anchor = select.getBoundingClientRect();
    const minWidth = Math.max(anchor.width, MIN_WIDTH);
    list.style.minWidth = `${minWidth}px`;
    setPlacement({ ...placeFloating(anchor, { width: list.offsetWidth, height: list.offsetHeight }, viewportSize(), { side: "bottom", gap: GAP, rtl: isRtl(select) }), minWidth });
  }, [listRef, selectRef, options]);
  useLayoutEffect(() => {
    if (placement) listRef.current?.querySelector(`[data-option="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at, placement, listRef]);

  return (
    <div
      ref={listRef}
      id={id}
      role="listbox"
      popover="manual"
      data-side={placement?.side}
      data-select-list=""
      {...motion.exitProps}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => event.stopPropagation()}
      style={{ left: placement?.left ?? 0, top: placement?.top ?? 0, minWidth: placement?.minWidth, maxHeight: placement?.room, visibility: placement ? undefined : "hidden" }}
      className={cn(MENU_SHEET, "fixed inset-auto m-0 w-max max-w-80 overflow-y-auto overscroll-contain text-start", placement && motion.className)}
    >
      {options.map((option, index) => {
        const group = groupOf(option);
        const disabled = optionDisabled(option);
        return (
          <Fragment key={index}>
            {group && group !== groupOf(options[index - 1]) && <div role="presentation" className={MENU_HEADING}>{group.label}</div>}
            <div
              id={`${id}-${index}`}
              data-option={index}
              role="option"
              aria-selected={option.selected}
              aria-disabled={disabled || undefined}
              title={option.title || undefined}
              onPointerMove={() => { if (!disabled && at !== index) onAt(index); }}
              onClick={() => { if (!disabled) onPick(option); }}
              className={cn("flex min-h-7.5 shrink-0 items-center gap-1.5 rounded-menu-row px-2.75 py-1.25 text-lg leading-5 text-ink",
                disabled ? "opacity-50" : "cursor-pointer", index === at && "bg-menu-hover")}
            >
              <span className="min-w-0 flex-1 truncate">{optionLabel(option)}</span>
              {option.selected && <Check size={14} aria-hidden="true" className="shrink-0 text-ink" />}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
