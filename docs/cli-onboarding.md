# Terminal setup

Install [Node.js](https://nodejs.org/) 24 or newer and git. Openpals has no npm
package; run it from a clone of its source:

```sh
git clone https://github.com/borjasolerme/Openpals.git && cd Openpals
ELECTRON_SKIP_BINARY_DOWNLOAD=1 corepack pnpm install --frozen-lockfile
corepack pnpm exec vite build      # the web UI the workspace serves
corepack pnpm openpals
```

`corepack pnpm openpals` runs `node --experimental-strip-types server/openpals.ts`;
this page writes it as `openpals` (`server/openpals.ts` runs the same CLI, and an installed package answers to both `openpals` and `openpals`, its name before the rename). Use the same command, from the clone, next time. The first launch guides you through setup; later launches reuse your saved AI connection and phone-access choice. `openpals start` is the same as the bare command. If that workspace is already running, Openpals opens it instead of starting a second server.

## First launch

The setup wizard uses Clack. Use ↑/↓ and Enter to select an option. Plain terminals show numbered choices instead.

1. Choose ChatGPT/Codex, Claude Code, or an API service. Existing supported connections are also listed.
2. Sign in with the provider, or paste an API key into the hidden prompt. Setup asks before installing a missing Codex or Claude CLI. Codex also offers device-code sign-in for a remote terminal. API choices include OpenAI, OpenRouter, Groq, and other OpenAI-compatible endpoints.
3. Choose a model and save. An API connection asks permission to send a short test message, which the provider may charge for. Native CLI setup confirms sign-in; it does not test the chosen model with a message. Model access is checked when you send one.
4. Optionally connect a phone, or choose **Skip for now**. Your AI setup is already saved before this step.

The workspace then starts and opens its local address in a browser on this computer. On SSH or a computer without a graphical desktop, open the printed address using an appropriate connection instead. Automatic browser opening only uses the local address; `--no-open` disables it.

Keep the terminal open while using your bots. This runs a foreground server, not an installed background service. Ctrl-C stops the server without deleting saved work; closing the browser alone does not stop it. Bots keep working only while the computer and server are running.

Codex and Claude Code support agent tools. API-key connections currently support chat only. A ChatGPT or Claude subscription does not include separately billed API usage. Changing the saved default affects **new bots only**; existing bots and conversations keep their settings.

## Optional phone access

A phone cannot connect to this computer's `localhost` address. The harness also does not listen on your LAN address. The guide does not create a phone QR until a configured HTTPS address has been checked against this workspace.

Choose one connection method:

- **Existing Tailscale:** both computer and phone must already be signed in to the same tailnet, with HTTPS certificates enabled. Setup asks before enabling HTTPS serving to that tailnet; it does not install or sign in to Tailscale for you.
- **Existing HTTPS address (advanced):** supply the origin of a reverse proxy you already configured, such as `https://pal.example.com`. Do not paste a password, path, query, or pairing code. Entering an address does not create the proxy or open a LAN listener.

After the connection is ready:

- **iPhone/iPad:** scan the QR with Camera to open Safari. If you already have the Openpals iOS app, use its pairing scanner or paste the full link there.
- **Android:** the QR is an app link, so scan it inside the Openpals app. To use a browser instead, open the web address printed above it and type the code.

Choose **Connect** on the phone. Scanning alone is not a successful pairing. The code is private, single-use, and expires after five minutes. Guided phone pairing grants client access for chat and approvals, not settings or pairing administration.

If the workspace starts but its HTTPS check fails, the local workspace remains usable and no phone code is created. Fix the connection and run `openpals pair` in another terminal to try again. A missing Tailscale prerequisite can prevent startup; follow the printed error, or use `openpals --local`. To add phone access after skipping it, stop the server, run `openpals setup`, then start it again.

## Commands

The examples below write `openpals` for `corepack pnpm openpals`, run from the clone.

| Command | Use |
| --- | --- |
| `openpals` | Set up once, then start with saved settings. |
| `openpals setup` | Revisit AI and optional phone setup, save, and exit without starting. This is not a reset. |
| `openpals --no-open` | Start without opening a browser. |
| `openpals --local` | Ignore saved remote access for this launch; keep the saved choice for next time. |
| `openpals --no-pair` | Suppress phone setup prompts and pairing codes. This does **not** turn off saved remote access; use `--local` for that. |
| `openpals pair` | Create another phone pairing code while the configured workspace and HTTPS connection are running. |
| `openpals sessions` | List paired devices; `openpals sessions revoke ID` signs one out. |
| `openpals serve` | Start without onboarding prompts or automatic browser opening; specify remote-access flags explicitly for a service. |

`start` accepts the same server options as `serve`, including `--port`, `--data-dir`, `--tailscale`, and `--public-url`. Keep using your custom data directory and port when starting or pairing:

```sh
openpals setup --data-dir /path/to/openpals-data --port 8799
openpals --data-dir /path/to/openpals-data --port 8799
```

Setup needs an interactive terminal. Later starts can run without one once setup is complete. Stop a running server before changing its setup or access mode: `--local` does not turn off a remote connection belonging to a server that is already running. You do not need to delete configuration, bots, or conversations to reconfigure it.

## Credentials and cancellation

API keys are hidden while typed or pasted. New API connections save their key in the data directory's `config.json` as **plaintext, not encrypted**, with owner-only permissions (`0600`) on Unix. Keep this file and backups private. Native provider sign-in credentials are managed by the provider's own CLI.

The packaged desktop app does not keep your AI provider and service keys there: it encrypts them with the operating system (Keychain on macOS, DPAPI on Windows, the system secret store on Linux, where a desktop without one gets only Electron's fixed-key obfuscation) in `credentials.bin` and moves keys it finds in `config.json` into that store at startup. Keys entered through this CLI setup, OpenCode provider keys, keys given to one engine (`environment` or `key`), and MCP header values stay plaintext in `config.json`, on desktop too. `mcp-oauth.json` is also plaintext.

Ctrl-C during AI setup leaves unsaved Openpals changes unapplied. Installations and provider sign-ins already completed remain available. Ctrl-C during the later phone step keeps the AI setup you already saved, and exits without starting a server. Run `openpals setup` to continue; no destructive reset is needed.

For remote access and background deployment options, see [self-hosting](self-hosting.md) and [the VPS guide](deploy-vps.md).
