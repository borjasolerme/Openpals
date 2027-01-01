// Lending the computer the person is on to the server this window shows, from any page: where it stands, the one thing
// still missing, and the buttons that move it on. The desktop app asks the person; a page only shows and requests.
import { useEffect, useState } from "react";
import { api } from "@/state/store";
import { t } from "./i18n";
import { lendingBridge, needsMacPermissions, type LendingState } from "./lending";
import type { WorkComputer } from "./work-computers";

export type LendStage = "off" | "paused" | "connecting" | "permissions" | "ready";
/** What the person allows, in the order shown: macOS's two permissions, or screen control when it is off or stopped. */
export type LendPermission = "screen" | "accessibility" | "control";

export interface LendStatus {
  stage: LendStage;
  /** This computer's id on this server, which is its target's id in the desktop app; null until it joined. */
  id: string | null;
  missing: readonly LendPermission[];
}

/** The computer this desktop app runs on, while its window shows another computer's server; null anywhere else. */
export function useComputerHere(): { here: LendingState | null; update: (next: LendingState) => void } {
  const bridge = lendingBridge();
  const remote = bridge !== null && window.ogb?.app?.ownPage !== true;
  const [here, setHere] = useState<LendingState | null>(null);
  useEffect(() => {
    if (!bridge || !remote) return;
    let alive = true;
    void bridge.state().then((next) => { if (alive) setHere(next); }).catch(() => {});
    const stop = bridge.onChanged((summary) => { if (alive) setHere((current) => current && { ...current, ...summary }); });
    return () => { alive = false; stop(); };
  }, [bridge, remote]);
  return { here, update: setHere };
}

export function lendStatus(here: LendingState, computers: readonly Pick<WorkComputer, "id" | "online" | "screenReady">[], joined: string | null = null): LendStatus {
  const target = here.targets.find((entry) => computers.some((computer) => computer.id === entry.id)) ?? here.targets.find((entry) => entry.id === joined);
  const at = (stage: LendStage, missing: readonly LendPermission[] = []): LendStatus => ({ stage, id: target?.id ?? null, missing });
  if (!target || target.problem === "signed-out" || !here.on) return at("off");
  if (here.paused || target.paused) return at("paused");
  const computer = computers.find((entry) => entry.id === target.id);
  if (!computer?.online) return at("connecting");
  if (!here.lendsScreen) return at("permissions", ["control"]);
  if (needsMacPermissions(here)) {
    const missing = here.screen?.missing ?? ["screen", "accessibility"];
    return missing.length > 0 ? at("permissions", (["screen", "accessibility"] as const).filter((each) => missing.includes(each))) : at("connecting");
  }
  if (here.screen?.reason === "starting") return at("connecting");
  if (computer.screenReady === false) return here.screen?.ready ? at("connecting") : at("permissions", ["control"]);
  return at("ready");
}

export interface PairingLink { id: string; code: string; url: string | null; expiresAt: number }

/** A one-time link that only lends the computer it is pasted on. */
export function makeLendLink(): Promise<PairingLink> {
  return api<PairingLink>("/api/auth/pairing", { method: "POST", body: JSON.stringify({ scopes: ["lend"], label: t("workComputer.guide.pairingLabel") }) });
}

export interface LendHere extends LendStatus {
  here: LendingState;
  pending: boolean;
  error: string;
  /** Joins, or resumes; false when the person said no. */
  start(): Promise<boolean>;
  pause(): Promise<void>;
  allow(permission: LendPermission): Promise<void>;
  /** True when a folder or drive was added. */
  addFolder(): Promise<boolean>;
}

/** Null where there is nothing to lend from: a browser, a phone, the server's own page, or a server that takes none. */
export function useLendHere({ computers, refresh }: { computers: readonly WorkComputer[] | null; refresh: () => void }): LendHere | null {
  const { here, update } = useComputerHere();
  const [joined, setJoined] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const bridge = lendingBridge();
  if (!here || !bridge || !computers) return null;
  const status = lendStatus(here, computers, joined);

  const run = async (request: () => Promise<LendingState>): Promise<LendingState | null> => {
    setPending(true);
    setError("");
    try {
      const next = await request();
      update(next);
      return next;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return null;
    } finally {
      setPending(false);
      refresh();
    }
  };
  const join = async () => {
    const before = new Set(here.targets.map((target) => target.id));
    const link = await makeLendLink();
    const next = await bridge.addLink(link.url ?? `${location.origin}/pair#code=${link.code}&lend=1`);
    setJoined(next.targets.find((target) => !before.has(target.id))?.id ?? null);
    return next;
  };
  const isMember = status.id !== null && here.targets.some((target) => target.id === status.id && target.problem !== "signed-out");
  return {
    ...status, here, pending, error,
    async start() {
      if (status.stage !== "off" && status.stage !== "paused") return true;
      const next = await run(!isMember ? join : !here.on ? bridge.turnOn : here.paused ? bridge.resume : () => bridge.resumeTarget(status.id!));
      if (!next?.on || next.paused) return false;
      return next.targets.some((target) => !target.paused && (isMember ? target.id === status.id : !here.targets.some((old) => old.id === target.id)));
    },
    async pause() { if (status.id) await run(() => bridge.pauseTarget(status.id!)); },
    async allow(permission) {
      await run(permission !== "control" ? () => bridge.openPrivacy(permission) : here.lendsScreen ? bridge.allowScreen : () => bridge.setScreen(true));
    },
    async addFolder() {
      const before = new Set(here.folders.map((folder) => folder.id));
      return (await run(bridge.addFolder))?.folders.some((folder) => !before.has(folder.id)) ?? false;
    },
  };
}
