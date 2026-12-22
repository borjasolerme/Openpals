import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, X } from "lucide-react";
import { useLeave } from "@/hooks/use-leave";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { dismissToast, useToasts, type Toast } from "@/lib/toast";
import { Button } from "./Button";
import { IconButton } from "./IconButton";

function ToastCard({ toast }: { toast: Toast }) {
  const { leaving, leave } = useLeave(() => dismissToast(toast.id));
  const [held, setHeld] = useState(false);
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => leaveRef.current(), toast.duration);
    return () => window.clearTimeout(timer);
  }, [held, toast.duration]);
  const Icon = toast.tone === "danger" ? CircleAlert : toast.tone === "success" ? Check : null;
  return (
    <div
      data-toast=""
      role={toast.tone === "danger" ? "alert" : "status"}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={cn("menu-surface pointer-events-auto flex w-max max-w-full items-center gap-2 rounded-xl py-2 pe-2 ps-3 text-base text-ink",
        leaving ? "animate-notice-out" : "animate-notice-in")}
    >
      {Icon && <Icon size={16} aria-hidden="true" className={cn("shrink-0", toast.tone === "danger" ? "text-danger" : "text-success")} />}
      <span className="min-w-0 flex-1 break-words">{toast.text}</span>
      {toast.action && <Button size="sm" onClick={() => { leave(); toast.action?.onClick(); }}>{toast.action.label}</Button>}
      <IconButton size="sm" label={t("common.close")} onClick={leave} icon={<X size={14} />} />
    </div>
  );
}

/** Where toasts appear: the corner, or over the middle of the page for one that offers a way back. Mounted once. */
export function ToastHost() {
  const toasts = useToasts();
  const region = (offersAction: boolean, className: string) => (
    <div className={cn("pointer-events-none fixed z-[90] flex flex-col items-center gap-2", className)}>
      {toasts.filter((toast) => Boolean(toast.action) === offersAction).map((toast) => <ToastCard key={toast.id} toast={toast} />)}
    </div>
  );
  return (
    <>
      {region(false, "inset-x-4 bottom-22 sm:start-auto sm:end-4 sm:bottom-4 sm:max-w-90 sm:items-end")}
      {region(true, "inset-x-4 bottom-22 mx-auto max-w-110")}
    </>
  );
}
