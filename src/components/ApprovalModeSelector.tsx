import { Fragment, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ListChecks } from "lucide-react";

import { approvalModeFor, type ApprovalMode } from "../../shared/approval-mode";
import { cn } from "@/lib/cn";
import { useMenuMotion } from "./MenuMotion";
import { MENU_SEPARATOR, MENU_SHEET } from "./menu-recipe";
import { APPROVAL_LEVELS_URL, openExternalLink } from "@/lib/app-links";
import { t } from "@/lib/i18n";
import { fieldClass } from "./ui/Input";
import { MenuItem } from "./ui/MenuItem";
import {
  approvalModeOptions,
  approvalModeOptionsFor,
  approvalModeSelectionRequiresLocalDesktop,
  shownApprovalMode,
} from "@/lib/approval-mode-options";

export {
  approvalModeOptions,
  approvalModeOptionsFor,
  approvalModeSelectionRequiresLocalDesktop,
} from "@/lib/approval-mode-options";

export function ApprovalModeSelector({
  approvalMode,
  autoApprove,
  providerName,
  driverKind,
  onSelect,
  align = "left",
  menuDirection = "up",
  wide = false,
  busy = false,
  trustedModesAvailable = true,
  trustedModesNotice,
  onManageCommandAllowlist,
}: {
  approvalMode?: ApprovalMode;
  autoApprove?: boolean;
  providerName: string;
  driverKind: string;
  onSelect: (mode: ApprovalMode) => void;
  align?: "left" | "right";
  menuDirection?: "up" | "down";
  wide?: boolean;
  busy?: boolean;
  trustedModesAvailable?: boolean;
  trustedModesNotice?: string;
  onManageCommandAllowlist?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const motion = useMenuMotion(open);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const mode = shownApprovalMode(driverKind, approvalModeFor({ approvalMode, autoApprove }));
  const allOptions = approvalModeOptions();
  const current = approvalModeOptionsFor(driverKind).find((option) => option.mode === mode)
    ?? allOptions.find((option) => option.mode === mode)
    ?? allOptions[0];
  const visibleOptions = approvalModeOptionsFor(driverKind, trustedModesAvailable);
  const requiresLocalDesktop = approvalModeSelectionRequiresLocalDesktop(
    mode,
    trustedModesAvailable,
  );

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  const CurrentIcon = current.Icon;
  const modesDisabled = requiresLocalDesktop;
  const allowlistAction = onManageCommandAllowlist && (
    <MenuItem
      onClick={() => {
        setOpen(false);
        triggerRef.current?.focus();
        onManageCommandAllowlist();
      }}
      icon={<ListChecks size={16} />}
      label={t("commandAllowlist.title")}
    />
  );
  return (
    <div className={cn("relative flex items-center", wide && "w-full")} ref={wrapperRef}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("approvalMode.triggerAria", { mode: current.label, provider: providerName })}
        title={wide ? undefined : current.chip}
        onClick={() => setOpen((value) => !value)}
        className={
          wide
            ? fieldClass("md", "flex h-10 items-center justify-between px-3.5 text-left")
            : "flex size-8 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-fill-strong hover:text-ink"
        }
      >
        {wide ? (
          <span className="flex min-w-0 items-center gap-2">
            <CurrentIcon size={14} className="shrink-0 opacity-70" />
            <span className="truncate">{current.label}</span>
          </span>
        ) : (
          <CurrentIcon size={16} className="shrink-0 opacity-80" />
        )}
        {wide && <ChevronDown size={14} aria-hidden className="shrink-0 text-ink-secondary" />}
      </button>

      {motion.shown && (
        <div
          role="menu"
          data-side={menuDirection === "up" ? "top" : "bottom"}
          aria-label={t("approvalMode.menuAria", { provider: providerName })}
          {...motion.exitProps}
          className={cn(
            "absolute z-40 w-85 overflow-hidden", MENU_SHEET,
            menuDirection === "up" ? "bottom-full mb-2" : "top-full mt-2",
            align === "right" ? "right-0" : "left-0",
            wide && "w-full min-w-85",
            motion.className,
          )}
        >
          <div className="px-2 pb-1 pt-1.5">
            <div className="text-lg font-medium text-ink">
              {t("approvalMode.question", { provider: providerName })}
            </div>
            {busy && <p role="status" className="mt-1 text-sm leading-snug text-ink-secondary">{t("approvalMode.whileWorking")}</p>}
            <button
              type="button"
              onClick={() => void openExternalLink(APPROVAL_LEVELS_URL)}
              className="mt-1 text-sm text-ink-secondary underline underline-offset-2 hover:text-ink"
            >
              {t("approvalMode.learnMore")}
            </button>
          </div>
          <div role="separator" className={MENU_SEPARATOR} />
          <div className="flex flex-col gap-0.5">
            {visibleOptions.map((option) => {
              const selected = option.mode === mode;
              const Icon = option.Icon;
              return (
                <Fragment key={option.mode}>
                  <MenuItem
                    role="menuitemradio"
                    aria-checked={selected}
                    disabled={modesDisabled}
                    title={requiresLocalDesktop ? t("approvalMode.customLocalOnly") : undefined}
                    onClick={() => {
                      onSelect(option.mode);
                      setOpen(false);
                    }}
                    icon={<Icon size={16} />}
                    label={option.label}
                    note={option.description}
                    trailing={selected && <Check size={14} className="shrink-0" />}
                  />
                  {option.mode === "full" && allowlistAction}
                </Fragment>
              );
            })}
            {!visibleOptions.some((option) => option.mode === "full") && allowlistAction}
            {!trustedModesAvailable && (trustedModesNotice || driverKind === "codex" || requiresLocalDesktop) && (
              <div className="px-2 py-1.5 text-sm leading-snug text-ink-tertiary">
                {trustedModesNotice ?? t("approvalMode.customLocalOnlyDot")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
