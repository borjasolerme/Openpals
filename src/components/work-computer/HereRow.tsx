import { useEffect, useRef, useState } from "react";
import { Check, FolderPlus, Pause } from "lucide-react";
import { t } from "@/lib/i18n";
import type { LendHere } from "@/lib/lend-here";
import { LinkRow } from "../bot-panel/rows";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { LendPermissions } from "./LendPermissions";
import { PlaceRow } from "./PlaceRow";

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
  const connecting = active && stage === "connecting";
  const aside = connecting
    ? <span role="status" className="flex shrink-0 items-center gap-1.5 text-base text-ink-secondary"><Spinner size={13} />{t("lending.state.connecting")}</span>
    : checked && stage === "ready" ? null
      : active && stage === "permissions" ? null
        : <Button size="sm" variant="primary" pending={lend.pending} onClick={() => void use()} data-use-here>{t(stage === "paused" ? "lending.resume" : "workPlace.here.use")}</Button>;
  return (
    <div data-here-stage={stage}>
      <PlaceRow choice={id ?? "here"} title={t("workPlace.here.title", { device: lend.here.device })} checked={checked} onChoose={() => { if (!checked || stage !== "ready") void use(); }} disabled={lend.pending} aside={aside} />
      {lend.error && <p role="alert" className="px-3.5 pb-2 text-base text-danger md:px-2">{lend.error}</p>}
      {active && stage === "permissions" && (
        <div className="pb-2">
          <LendPermissions lend={lend} />
          {!checked && <div className="px-3.5 pt-1 md:px-2"><Button size="sm" variant="ghost" disabled={lend.pending} onClick={cancel}>{t("common.cancel")}</Button></div>}
        </div>
      )}
      {checked && stage === "ready" && (
        <div className="pb-1" data-here-connected>
          <p className="flex items-center gap-1.5 px-3.5 pb-1.5 text-base text-success md:px-2 md:text-sm"><Check size={14} aria-hidden="true" />{t("workPlace.here.worksHere")}</p>
          <LinkRow data-panel-link="here-files" icon={FolderPlus} onClick={() => void lend.addFolder()}>
            {t("workPlace.here.files")}{lend.here.folders.length > 0 && <span className="ms-1.5 text-ink-secondary">{lend.here.folders.map((folder) => folder.name).join(", ")}</span>}
          </LinkRow>
          <LinkRow data-panel-link="here-pause" icon={Pause} onClick={() => void lend.pause()}>{t("workPlace.here.pause", { device: lend.here.device })}</LinkRow>
        </div>
      )}
    </div>
  );
}
