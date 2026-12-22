// Watching a video: ChatGPT's Video Understanding app hands the model a clip's frames and the sound of the same seconds.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseToml } from "../toml-lite.ts";
import { AUDIO_INPUT_MODELS } from "./codex-audio-catalog.ts";
import { codexHome } from "./codex-identity.ts";

/** The app's id in codex-cli 0.171.0's `app/list`. An account without it gets no tool. */
const VIDEO_APP = "connector_openai_video_tool";

function configuredApps(env: Record<string, string | undefined>): string[] {
  const home = codexHome(env);
  if (!home) return [];
  try {
    const { apps } = parseToml(readFileSync(join(home, "config.toml"), "utf8"));
    return apps && typeof apps === "object" ? Object.keys(apps) : [];
  } catch {
    return [];
  }
}

export interface CodexVideoTurn {
  model: string | null;
  /** The turn runs on the person's own ChatGPT sign-in. */
  ownLogin: boolean;
  /** The bot may only use the tools its person chose. */
  scoped: boolean;
}

/** `-c` settings that turn on the video app and no other, or none where the turn cannot use it. */
export function codexVideoToolArgs(turn: CodexVideoTurn, env: Record<string, string | undefined>): string[] {
  if (!turn.ownLogin || turn.scoped || !turn.model || !AUDIO_INPUT_MODELS.has(turn.model)) return [];
  // Codex merges this table into config.toml's, where an app with a table of its own is on whatever `_default` says.
  const off = [...new Set(["_default", ...configuredApps(env)])].filter((id) => id !== VIDEO_APP);
  const apps = [...off.map((id) => `${JSON.stringify(id)} = { enabled = false }`), `${VIDEO_APP} = { enabled = true }`];
  return ["-c", "features.apps=true", "-c", `apps={ ${apps.join(", ")} }`];
}
