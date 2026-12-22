import { ArrowDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { RoundButton } from "./ui/RoundButton";

export function JumpToLatestButton({ onClick, leaving = false }: { onClick: () => void; leaving?: boolean }) {
  return (
    <RoundButton
      onClick={onClick}
      inert={leaving}
      label={t("chat.jumpToLatestAria")}
      title={t("chat.jumpToLatest")}
      icon={<ArrowDown size={16} aria-hidden="true" />}
      className={cn("pointer-events-auto size-8 shadow-knob", leaving ? "animate-hint-out" : "animate-hint-in")}
    />
  );
}
