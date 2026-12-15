// Claude Code 2.1.337 names every session it runs, `-p` calls included, with a side call to the model that Openpals
// never reads; this setting turns that call off.
export function withoutSessionNaming(env: NodeJS.ProcessEnv): void {
  env.CLAUDE_CODE_DISABLE_TERMINAL_TITLE = "1";
}
