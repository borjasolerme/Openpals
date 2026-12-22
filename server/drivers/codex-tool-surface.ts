// Child-process-only overrides (the standalone Codex install stays untouched). The desktop-app browser is
// not available in Codex CLI, so its tool is off; native web search stays governed by the user's config.
// https://developers.openai.com/codex/browser
/** `apps` are the settings that turn on single apps of the account; none of them is on without it. */
export function codexToolSurfaceArgs(apps: readonly string[] = []): string[] {
  return [
    "-c", "features.browser_use=false",
    "-c", "features.browser_use_external=false",
    "-c", "features.computer_use=false",
    // The account's Apps catalog (codex-cli 0.160.1 `features.apps`) is loaded into every turn. On a local model
    // that catalog is most of the request, and past it the model writes tool calls as plain text instead of calling them.
    ...(apps.length ? apps : ["-c", "features.apps=false"]),
    // An inline table: some CLIs read quoted dotted keys literally.
    "-c", 'plugins={ "browser@openai-bundled" = { enabled = false }, "computer-use@openai-bundled" = { enabled = false }, "unified-computer-use@openai-bundled" = { enabled = false } }',
    // Native web search needs no desktop browser connection; keep the user's/provider's mode.
  ];
}
