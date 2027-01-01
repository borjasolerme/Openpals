import { Check } from "lucide-react";
import { t } from "@/lib/i18n";
import type { LendHere, LendPermission } from "@/lib/lend-here";
import type { LocaleKey } from "@/locales";
import { rowCls, titleCls } from "../bot-panel/rows";
import { Button } from "../ui/Button";

const LABEL: Record<LendPermission, LocaleKey> = {
  screen: "workPlace.here.see", accessibility: "workPlace.here.operate", control: "workPlace.here.control",
};

/** What is still to allow on this computer, one row each: a given one keeps its row with a tick. */
export function LendPermissions({ lend }: { lend: LendHere }) {
  const rows: readonly LendPermission[] = lend.missing.includes("control") ? ["control"] : ["screen", "accessibility"];
  const next = lend.missing[0];
  return (
    <div data-lend-permissions className="flex flex-col">
      {rows.map((permission) => (
        <div key={permission} className={rowCls} data-lend-permission={permission}>
          <span className={`min-w-0 flex-1 ${titleCls}`}>{t(LABEL[permission])}</span>
          {lend.missing.includes(permission)
            ? <Button size="sm" variant={permission === next ? "primary" : "secondary"} pending={lend.pending && permission === next} disabled={lend.pending} onClick={() => void lend.allow(permission)}>{t("lending.screen.allow")}</Button>
            : <Check size={16} role="img" aria-label={t("workPlace.here.allowed")} className="text-success" />}
        </div>
      ))}
      <p className="px-3.5 pb-1 text-base text-ink-secondary [text-wrap:pretty] md:px-2 md:text-sm">{t("workPlace.here.allowHint")}</p>
    </div>
  );
}
