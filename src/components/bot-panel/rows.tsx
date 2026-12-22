import type { ReactNode, Ref } from "react";
import { Check, ChevronRight, Trash2, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/cn";
import { useAdvancedMode } from "@/lib/interface-mode";
import { BOT_COLORS, type BotColor } from "@/lib/mascot";
import { Switch } from "../SettingsPrimitives";
import { Button, buttonClass } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Input } from "../ui/Input";

export const rowCls = "flex min-h-11.5 items-center gap-2.5 px-3.5 py-2.5 md:min-h-8 md:gap-1.5 md:rounded-lg md:px-2 md:py-1.5";
export const titleCls = "text-lg font-medium text-ink md:text-base md:font-normal";
export const rowIconCls = "flex size-8 shrink-0 items-center justify-center rounded-full bg-fill-subtle text-ink-secondary md:size-6 md:bg-transparent";
const hintCls = "mt-px text-base leading-snug text-ink-secondary md:text-sm md:text-ink-tertiary";
export const buttonCls = buttonClass({  }, "shrink-0");

export function CardLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-1 mb-2.5 mt-5.5 flex min-h-5 items-center justify-between gap-3 text-base text-ink-secondary md:mx-3">
      <span className="min-w-0 truncate">{children}</span>
      {action}
    </div>
  );
}

export function LabelAction({ children, onClick, ...rest }: { children: ReactNode; onClick: () => void; "aria-label"?: string; "data-panel-action"?: string }) {
  return (
    <Button variant="ghost" size="sm" {...rest} onClick={onClick} className="shrink-0">
      {children}
    </Button>
  );
}

export function Card({ label, action, anchor, children }: { label?: ReactNode; action?: ReactNode; anchor?: string; children: ReactNode }) {
  const advanced = useAdvancedMode();
  return (
    <section data-panel-card={anchor}>
      {label ? <CardLabel action={action}>{label}</CardLabel> : <div className="h-3.5" />}
      <div
        data-panel-card-surface=""
        className={cn(
          "border-[0.5px] border-line-subtle max-md:divide-y max-md:divide-line-subtle max-md:overflow-hidden max-md:rounded-4xl md:p-1",
          advanced ? "rounded-2xl bg-fill-subtle" : "rounded-xl bg-composer",
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function RowText({ title, hint, clampHint = false }: { title: ReactNode; hint?: ReactNode; clampHint?: boolean }) {
  return (
    <div className="min-w-0 flex-1">
      <div className={titleCls}>{title}</div>
      {hint && <div className={cn(hintCls, clampHint && "line-clamp-2 break-words")}>{hint}</div>}
    </div>
  );
}

export function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className={rowIconCls} aria-hidden="true">
      <Icon size={16} />
    </span>
  );
}

export function BotSwitch({ color, checked, ...props }: Parameters<typeof Switch>[0] & { color: BotColor }) {
  return <Switch {...props} checked={checked} style={checked ? { backgroundColor: BOT_COLORS[color] } : undefined} />;
}

export function SwitchRow({ title, hint, clampHint, checked, onChange, disabled, color, label, tooltip, extra, ...rest }: {
  title: ReactNode;
  hint?: ReactNode;
  clampHint?: boolean;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  color: BotColor;
  label?: string;
  tooltip?: string;
  extra?: ReactNode;
  "data-panel-row"?: string;
}) {
  return (
    <div {...rest} className={rowCls}>
      <RowText title={title} hint={hint} clampHint={clampHint} />
      {extra}
      <BotSwitch
        color={color}
        checked={checked}
        disabled={disabled}
        title={tooltip}
        aria-label={label ?? (typeof title === "string" ? title : undefined)}
        onClick={onChange}
        className="disabled:cursor-not-allowed"
      />
    </div>
  );
}

export function NavRow({ title, hint, value, icon, onClick, drill = true, danger = false, disabled, tooltip, ...rest }: {
  title: ReactNode;
  hint?: ReactNode;
  value?: ReactNode;
  icon?: LucideIcon;
  onClick: () => void;
  drill?: boolean;
  danger?: boolean;
  disabled?: boolean;
  tooltip?: string;
  ref?: Ref<HTMLButtonElement>;
  "data-panel-row"?: string;
  "data-panel-page"?: string;
}) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled}
      title={tooltip}
      onClick={onClick}
      className={cn(rowCls, "w-full text-left enabled:hover:bg-fill disabled:cursor-default disabled:opacity-45")}
    >
      {icon && <RowIcon icon={icon} />}
      <div className="min-w-[45%] flex-1">
        <div className={cn(titleCls, danger && "text-danger")}>{title}</div>
        {hint && <div className={hintCls}>{hint}</div>}
      </div>
      {value !== undefined && value !== null && value !== "" && (
        <span className="inline-flex min-w-0 max-w-[45%] items-center gap-1 text-base text-ink-secondary md:text-sm"><span className="truncate">{value}</span></span>
      )}
      {drill && <ChevronRight size={14} className="shrink-0 text-ink-tertiary" aria-hidden="true" />}
    </button>
  );
}

export function ColRow({ children, ...rest }: { children: ReactNode; "data-panel-row"?: string }) {
  return <div {...rest} className={cn(rowCls, "flex-col items-stretch gap-2")}>{children}</div>;
}

export function NoteRow({ children, tone }: { children: ReactNode; tone?: "warn" }) {
  return (
    <div className={rowCls}>
      <div className={cn("text-base leading-snug md:text-xs", tone === "warn" ? "text-warning" : "text-ink-secondary")}>{children}</div>
    </div>
  );
}

export function LinkRow({ children, onClick, icon: Icon = ChevronRight, ...rest }: {
  children: ReactNode;
  onClick: () => void;
  icon?: LucideIcon;
  "data-panel-link"?: string;
}) {
  return (
    <button type="button" {...rest} onClick={onClick} className={cn(rowCls, "w-full text-left text-base text-ink-secondary hover:bg-fill hover:text-ink md:text-sm")}>
      <span className="min-w-0 flex-1">{children}</span>
      <Icon size={14} className="shrink-0" aria-hidden="true" />
    </button>
  );
}

export function TrashButton({ label, onClick, disabled, ...rest }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  "data-panel-action"?: string;
}) {
  return (
    <IconButton
      {...rest}
      label={label}
      disabled={disabled}
      onClick={onClick}
      className="shrink-0"
      icon={<Trash2 size={14} aria-hidden="true" />}
    />
  );
}

export function RadioRow({ title, hint, checked, onClick, disabled, ...rest }: {
  title: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onClick: () => void;
  disabled?: boolean;
  "data-panel-choice"?: string;
}) {
  return (
    <button
      type="button"
      {...rest}
      role="radio"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={cn(rowCls, "w-full text-left enabled:hover:bg-fill disabled:cursor-not-allowed disabled:opacity-50")}
    >
      <RowText title={title} hint={hint} />
      <span className="flex w-4 shrink-0 text-ink">{checked && <Check size={16} aria-hidden="true" />}</span>
    </button>
  );
}

export function TextRow({ value, placeholder, label, action, disabled, onChange, onSubmit, ...rest }: {
  value: string;
  placeholder: string;
  label: string;
  action: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  "data-panel-form"?: string;
}) {
  return (
    <form
      {...rest}
      className={rowCls}
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim() && !disabled) onSubmit();
      }}
    >
      <Input
        value={value}
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="flex-1"
      />
      <Button type="submit" disabled={disabled || !value.trim()} className="shrink-0">{action}</Button>
    </form>
  );
}
