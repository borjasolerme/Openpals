// Credential env names and the strippers that keep them out of child processes. Lives apart from
// config.ts so the lists can grow (one name per engine) without that file growing with them.

/** Workspace credential env names; spawned engine CLIs must never inherit them. */
export const WORKSPACE_CREDENTIAL_ENV = [
  "XAI_API_KEY",
  "MISTRAL_API_KEY",
  "CEREBRAS_API_KEY",
  "OPENPALS_GROQ_API_KEY",
  "OPENPALS_GREENFERENCE_API_KEY",
  "OPENPALS_META_API_KEY",
  "OPENPALS_DEEPSEEK_API_KEY",
  "OPENPALS_ANTHROPIC_API_KEY",
  "OPENPALS_ANTHROPIC_API_URL",
  "OPENPALS_HOSTED_MODEL_TOKEN",
  "OPENPALS_HOSTED_MODELS",
  "OPENAI_COMPAT_API_KEY",
  "OPENAI_COMPAT_URL",
  "OPENPALS_OPENAI_API_KEY",
  "OPENPALS_OPENROUTER_API_KEY",
  "BOX_TOKEN",
  "OPENCODE_API_KEY",
  "OPENPALS_TTS_KEY",
  "OPENPALS_FISH_AUDIO_API_KEY",
  "OPENPALS_JEV_API_KEY",
  "OPENPALS_OPENROUTER_DECIDER_KEY",
  "OPENPALS_WORKERS_AI_TOKEN",
  "OPENPALS_OPENAI_IMAGE_KEY",
  "OPENPALS_CUSTOM_IMAGE_KEY",
  "OPENPALS_OPENAI_LIVE_KEY", "OPENPALS_TREG_KEY", "OPENPALS_POSTIZ_API_KEY",
  "COMPOSIO_API_KEY",
  // Not credentials, but they point a shell-capable agent at app-owned state.
  "OPENPALS_BROWSER_CONNECTION", "OPENPALS_USER_DATA", "OPENPALS_BOAT_API",
] as const;

/** Operator secrets only this process reads, plus every `OPENPALS_CLOUD_` var a host may set, so none of it reaches an engine. */
export const CONTROL_PLANE_ENV = ["OPENPALS_INSTALLATION_CREDENTIAL"] as const;
export const CONTROL_PLANE_ENV_PREFIX = "OPENPALS_CLOUD_";

/** Names compare case-insensitively because Windows environments do. */
export function stripControlPlaneEnv(env: Record<string, string | undefined>): void {
  for (const key of Object.keys(env)) {
    const name = key.toUpperCase();
    if (name.startsWith(CONTROL_PLANE_ENV_PREFIX) || (CONTROL_PLANE_ENV as readonly string[]).includes(name)) delete env[key];
  }
}

export function stripWorkspaceCredentialEnv(env: Record<string, string | undefined>): void {
  stripCredentialEnv(env, WORKSPACE_CREDENTIAL_ENV);
  stripControlPlaneEnv(env);
}

/** Deletes every spelling of the named secrets: a copied Windows environment keeps a variable's own casing
 * (`openai_api_key`), which an exact-name delete misses and the child still reads. A name in `keep` survives
 * only in exactly that spelling. */
export function stripCredentialEnv(env: Record<string, string | undefined>, names: readonly string[], keep: ReadonlySet<string> = new Set()): void {
  const secret = new Set(names.map((name) => name.toUpperCase()));
  for (const key of Object.keys(env)) if (secret.has(key.toUpperCase()) && !keep.has(key)) delete env[key];
}

const DESKTOP_STORE_KEY_ENV: ReadonlySet<string> = new Set(["MISTRAL_API_KEY", "CEREBRAS_API_KEY", "OPENAI_COMPAT_API_KEY", "OPENPALS_OPENAI_API_KEY", "OPENPALS_OPENROUTER_API_KEY"]);

/** A key an operator set on the server. Security: under the desktop app these variables hold workspace keys from its
 * encrypted store, which reach only the instances the workspace routes, never one with a URL of its own. */
export function operatorEnvKey(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.OPENPALS_DESKTOP_PARENT === "1" && DESKTOP_STORE_KEY_ENV.has(name) ? undefined : env[name];
}

/** Env a provider CLI may read as its billing identity; a foreign key must never move a subscription CLI onto API billing. */
export const PROVIDER_CREDENTIAL_ENV = [
  "CLINE_API_KEY",
  "ANTHROPIC_API_KEY",
  "FACTORY_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "KIMI_API_KEY",
  "MOONSHOT_API_KEY",
  "MINIMAX_API_KEY",
  "OPENAI_API_KEY",
  "OPENCODE_API_KEY",
  "XAI_API_KEY",
  "MISTRAL_API_KEY",
  "CEREBRAS_API_KEY",
  "GROQ_API_KEY",
  "GREENFERENCE_API_KEY",
  "META_API_KEY",
  "DEEPSEEK_API_KEY",
  "CURSOR_API_KEY",
  "CURSOR_AUTH_TOKEN",
] as const;

/** Provider keys OpenCode reads from its environment (with ANTHROPIC_API_KEY set it lists Anthropic's models). */
export const OPENCODE_PROVIDER_ENV = [
  "CLINE_API_KEY",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "KIMI_API_KEY",
  "MOONSHOT_API_KEY",
  "MINIMAX_API_KEY",
  "GROQ_API_KEY",
  "DEEPSEEK_API_KEY",
] as const;
