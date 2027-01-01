/** The app as the desktop shows another computer's server: its lending bridge, over the fixture's real lending client. */
import type { LendingBridge, LendingState } from "@/lib/lending";

const listeners = new Set<(state: LendingState) => void>();
const call = async (action: string, value?: unknown): Promise<LendingState> => {
  const response = await fetch(`/__fixture/lending/${action}`, { method: "POST", body: JSON.stringify({ value }) });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  for (const listener of listeners) listener(answer);
  return answer;
};
const lending = new Proxy({}, {
  get: (_target, name) => name === "onChanged"
    ? (listener: (state: LendingState) => void) => { listeners.add(listener); return () => listeners.delete(listener); }
    : (value?: unknown) => call(String(name), value),
}) as LendingBridge;
Object.assign(window, { ogb: { app: { version: "0.0.0", ownPage: false }, lending } });
setInterval(() => void call("state"), 1_000);

await import("@/main");
