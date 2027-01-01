import { useEffect, useRef, useState } from "react";
import { FolderPlus, Laptop, Pause } from "lucide-react";
import { t } from "@/lib/i18n";
import type { LendHere } from "@/lib/lend-here";
import { LinkRow } from "../bot-panel/rows";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { LendPermissions } from "./LendPermissions";
import { PlaceRow } from "./PlaceRow";

function LentHere({ lend }: { lend: LendHere }) {
  const { device, folders } = lend.here;
  return (
    <div data-here-connected>
      <LinkRow data-panel-link="here-files" icon={FolderPlus} onClick={() => void lend.addFolder()}>
        {t("workPlace.here.files")}{folders.length > 0 && <span className="ms-1.5 text-ink-tertiary">{folders.map((folder) => folder.name).join(", ")}</span>}
      </LinkRow>
      <LinkRow data-panel-link="here-pause" icon={Pause} onClick={() => void lend.pause()}>{t("workPlace.here.pause", { device })}</LinkRow>
    </div>
  );
}

/** The computer the person is on, in the list of places: Use lends it and asks for what is missing right here, and the
 * bot moves to it by itself once it can be used. */
export function HereRow({ lend, checked, onUse }: { lend: LendHere; checked: boolean; onUse: (id: string) => void }) {
  const [wanted, setWanted] = useState(false);
  const { stage, id } = lend;
  const arrive = useRef(onUse);
  arrive.current = onUse;
  useEffect(() => {
    if (!wanted || stage !== "ready" || !id) return;
    setWanted(false);
    arrive.current(id);
  }, [wanted, stage, id]);
  const use = async () => { if (await lend.start()) setWanted(true); };
  const cancel = () => { setWanted(false); void lend.pause(); };

  const active = wanted || checked;
  const working = checked && stage === "ready";
  const allowing = active && stage === "permissions";
  const connecting = active && stage === "connecting";
  const hint = working ? t("workPlace.here.worksHere")
    : connecting ? t("lending.state.connecting")
      : stage === "paused" ? t("workComputer.mac.state.paused") : t("workPlace.can.screen");
  const action = connecting ? <Spinner size={16} />
    : allowing && !checked ? <Button size="sm" variant="ghost" disabled={lend.pending} onClick={cancel}>{t("common.cancel")}</Button>
      : working || allowing ? undefined
        : <Button size="sm" variant="primary" pending={lend.pending} onClick={() => void use()} data-use-here>{t(stage === "paused" ? "lending.resume" : "workPlace.here.use")}</Button>;
  return (
    <div data-here-stage={stage}>
      <PlaceRow choice={id ?? "here"} icon={Laptop} title={t("workPlace.here.title", { device: lend.here.device })} hint={hint} checked={checked}
        disabled={lend.pending} onChoose={() => { if (!working) void use(); }} action={action}>
        {(lend.error || allowing || working) && (
          <>
            {lend.error && <p role="alert" className="px-3.5 pb-2 text-base text-danger md:px-2 md:text-sm">{lend.error}</p>}
            {allowing && <LendPermissions lend={lend} />}
            {working && <LentHere lend={lend} />}
          </>
        )}
      </PlaceRow>
    </div>
  );
}
