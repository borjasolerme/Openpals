import { useEffect, useRef, useState } from "react";
import { builtInBrowserEnabled } from "@/lib/feature-flags";
import { t } from "@/lib/i18n";
import { useThisComputerName } from "@/lib/place";
import { bestWorkChoice, useWorkComputers, workPatch, type WorkChoice } from "@/lib/work-computers";
import { useStore } from "@/state/store";
import { Button } from "../ui/Button";
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogPanel } from "../ui/Dialog";
import { Card } from "../bot-panel/rows";
import { SharedLoginsRow, sharedProfileId } from "./SharedLogins";
import { WorkPlaceChooser } from "./WorkPlace";

/** "Where does this bot work?", asked when New bot is chosen, before the bot is made. */
export function NewBotWorkStep() {
  const { state, dispatch } = useStore();
  const pending = state.newBotStep;
  const [choice, setChoice] = useState<WorkChoice>({ kind: "server" });
  const [picked, setPicked] = useState(false);
  const [shared, setShared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const createRef = useRef<HTMLButtonElement>(null);
  const asking = Boolean(pending);
  const { computers } = useWorkComputers(asking);
  const serverName = useThisComputerName(asking);
  useEffect(() => {
    if (!asking) return;
    setChoice({ kind: "server" });
    setPicked(false);
    setShared(false);
    setError("");
  }, [asking]);
  const best = computers ? bestWorkChoice(serverName, computers) : null;
  const suggested = best ? (best.kind === "mac" ? best.id : "server") : null;
  useEffect(() => {
    if (asking && !picked && suggested) setChoice(suggested === "server" ? { kind: "server" } : { kind: "mac", id: suggested });
  }, [asking, picked, suggested]);
  const close = () => dispatch({ type: "newBotStep", action: null });
  const create = async () => {
    if (!pending || saving) return;
    setSaving(true);
    setError("");
    try {
      const browserProfile = shared
        ? await sharedProfileId(state.config?.browserProfiles ?? [], (config) => dispatch({ type: "configStatus", config }))
        : null;
      close();
      dispatch({ ...pending, work: { ...workPatch(choice), ...(browserProfile ? { browserProfile } : {}) } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.profiles.saveError"));
    } finally {
      setSaving(false);
    }
  };
  const busy = saving || state.botCreationPending;
  return (
    <Dialog open={Boolean(pending)} onClose={close} initialFocusRef={createRef} busy={busy}>
      {(panelRef, dismiss) => (
        <DialogPanel ref={panelRef} data-new-bot-work-step>
          <DialogHeader title={t("workComputer.title")} description={t("workComputer.subtitle")} />
          <DialogBody>
            <WorkPlaceChooser value={choice} onChange={(next) => { setPicked(true); setChoice(next); }} />
            {builtInBrowserEnabled(state.config) && (
              <Card><SharedLoginsRow checked={shared} color="blue" onChange={() => setShared((on) => !on)} /></Card>
            )}
          </DialogBody>
          <div className="shrink-0 px-6 pb-3">
            {error ? <p role="alert" className="mb-2 text-sm text-danger">{error}</p> : null}
            <p className="text-sm text-ink-secondary">{t("workComputer.later")}</p>
          </div>
          <DialogFooter>
            <Button onClick={dismiss}>{t("common.cancel")}</Button>
            <Button ref={createRef} variant="primary" pending={busy} onClick={() => void create()}>{t("workComputer.create")}</Button>
          </DialogFooter>
        </DialogPanel>
      )}
    </Dialog>
  );
}
