import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { SettingsModal } from "../components/SettingsModal";
import { BotSettingsDialog } from "../components/BotSettingsDialog";
import { DefaultBotSettings } from "../components/NewBotDialog";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { StoreProvider, api, useStore } from "../state/store";
import type { Bot } from "../state/store-types";
import { applySkin } from "../lib/skins";
import { setLocale } from "../lib/i18n";
import "../styles.css";

setLocale("en");

let slowReads = false;
let readDelayMs = 1500;

function Fixture() {
  const { state, dispatch, flushBotPatches } = useStore();
  const bot = state.bots.find((candidate) => candidate.id === state.selectedId) ?? state.bots[0];
  const [saved, setSaved] = useState<Bot[]>([]);
  const [delayReads, setDelayReads] = useState(false);
  const toggleDelay = () => { slowReads = !slowReads; setDelayReads(slowReads); };
  useEffect(() => {
    // Delay reads after taking their snapshot to reproduce stale responses.
    const realFetch = window.fetch;
    const delayedFetch: typeof window.fetch = async (input, init) => {
      const response = await realFetch.call(window, input, init);
      const url = input instanceof Request ? input.url : String(input);
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      if (slowReads && /\/(history|overview|soul)(?:\?|$)/.test(url) && method === "GET") {
        await new Promise((resolve) => setTimeout(resolve, readDelayMs));
      }
      return response;
    };
    window.fetch = delayedFetch;
    return () => {
      if (window.fetch === delayedFetch) window.fetch = realFetch;
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && event.code === "KeyD") {
        event.preventDefault();
        slowReads = !slowReads;
        setDelayReads(slowReads);
        return;
      }
      if (!event.altKey || !/^[1-9]$/.test(event.key)) return;
      const target = state.bots[Number(event.key) - 1];
      if (target) { event.preventDefault(); dispatch({ type: "select", id: target.id }); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.bots, dispatch]);
  const readSaved = async () => {
    if (bot) await flushBotPatches(bot.id);
    const result = await api("/api/bots") as { bots: Bot[] };
    setSaved(result.bots);
  };
  return <main className="min-h-screen bg-panel p-8 text-ink">
    <h1 className="text-2xl font-semibold">Isolated bot settings verification</h1>
    <p className="my-3">Alt+1–9 switches bots; Alt+D toggles delayed reads, including while settings is open. All data is disposable.</p>
    <label><input type="checkbox" checked={delayReads} onChange={toggleDelay} /> Delay profile reads</label>
    <label className="ml-3">Read delay (ms) <Input size="sm" type="number" defaultValue={1500} min={0} className="w-24" onChange={(event) => { readDelayMs = Number(event.target.value); }} /></label>
    <div className="my-4 flex flex-wrap gap-3">
      {state.bots.map((candidate, index) => <Button key={candidate.id} onClick={() => dispatch({ type: "select", id: candidate.id })}>
        {index + 1}: {candidate.name}
      </Button>)}
    </div>
    {bot && <div className="flex flex-wrap gap-3">
      <Button onClick={() => dispatch({ type: "toggleSettings", open: true })}>Open settings</Button>
      <Button onClick={() => dispatch({ type: "duplicateBot", botId: bot.id })}>Duplicate selected bot</Button>
      <Button onClick={() => void api(`/__fixture/drift/${bot.id}`, { method: "POST" })}>Edit SOUL file outside app</Button>
      <Button onClick={() => void readSaved()}>Read saved profiles</Button>
    </div>}
    <p className="my-3">Selected: {bot?.name ?? "Loading…"}</p>
    <button onClick={() => dispatch({ type: "toggleAppSettings", open: true, section: "general" })}>Open app settings</button>
    {state.appSettingsOpen && <SettingsModal />}
    <DefaultBotSettings />
    <Button onClick={() => dispatch({ type: "newBot" })}>New bot</Button>
    {state.error && <p role="alert" className="text-danger">{state.error}</p>}
    <pre aria-label="Saved profiles" className="my-4 whitespace-pre-wrap">{JSON.stringify(saved.map(({ id, name, description, soul }) => ({ id, name, description, soul })), null, 2)}</pre>
    {state.sidePanel === "settings" && bot && <BotSettingsDialog key={bot.id} bot={bot} onClose={() => dispatch({ type: "closeSidePanel" })} />}
  </main>;
}

applySkin("midnight");
const root = createRoot(document.getElementById("root")!);
root.render(<StoreProvider><Fixture /></StoreProvider>);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
