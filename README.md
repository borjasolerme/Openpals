<h1 align="center">Openpals</h1>

<p align="center">
  <strong>Your own team of AI bots, in one simple chat app, on a computer you control.</strong>
</p>

<p align="center">
  <a href="#getting-started">Getting started</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="docs/deploy-vps.md">Self-hosting</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="#license">License</a>
</p>

> [!NOTE]
> Openpals is early. **[Download Openpals for Mac](https://github.com/borjasolerme/Openpals/releases/latest)** (Apple
> silicon), or build it from source for Linux. Some translations are still incomplete. Everything below that is marked
> as working runs today.

<img src="docs/assets/screenshots/chat.png" alt="Openpals in light mode: a sidebar of seven bots, each a coloured space mascot (a blue star, a blue ringed planet, a red comet, a blue rocket, a green saucer, a teal moon and a pink nebula), and the chat with the Planner, a blue star, where your question &quot;What do I need to know before my 10:00?&quot; sits in a blue bubble and the answer is a morning brief: today's meetings, two things that need you, and what it already handled" width="100%">

<p align="center"><sub><em>Each bot has its own chat, its own little mascot and its own colour, which your messages in its chat take on. The Planner answers with your morning brief.</em></sub></p>

---

## What is this, really?

Openpals is a chat app where every contact is an AI bot. You make a Researcher, a Writer, an Inbox helper, a
Developer, whatever you need, and you talk to each one in its own chat, like messaging a person.

Each bot has its own personality, memory, skills, automations and connected apps, and its own mascot: one of ten
simple space shapes (a planet, a ringed planet, a moon, a star, a comet, a sun, an asteroid, a saucer, a rocket or a
nebula) in the bot's colour, with a face that moves. It runs on the AI subscriptions you already pay for, like Claude
Code or Codex, so there is no new bill and no new account.

Your bots live on this computer or on an always-on server you own. Nothing goes through a hosted cloud of ours,
because there isn't one.

### Where your bots think, and where they work

Every bot has two places. Its **brain** (memory, chats, routines) lives in the Openpals server: on this computer, on
an always-on server (Boat or your own VPS), or on a Mac at home you reach through Tailscale. The computer it **works
on** (where it clicks, browses and installs things) is picked per bot, from one short list:

```
                ┌──────────────────────────────────────────┐
                │  Openpals server: the brain              │
                │  memory · chats · routines               │
                │  this computer, Boat/VPS, or a home Mac  │
                └──────────┬──────────────────────┬────────┘
                           │                      │
              ┌────────────▼─────────┐  ┌─────────▼──────────────┐
              │ Your server          │  │ A computer of yours    │
              │ commands and a       │  │ Mac mini, laptop, any  │
              │ browser, nothing to  │  │ computer with Openpals │
              │ set up               │  │ and its apps and files │
              └──────────────────────┘  └────────────────────────┘
```

**Add a computer** from that list gives you a one-time link. Paste it in Openpals on that computer and say yes once:
the link only lends the computer, it never shows that computer your bots or chats. On a Mac, allow Accessibility and
Screen Recording for Openpals. The computer connects out to the server's secure address, so it works from any country
with no ports to open, and you can pause or stop it from its menu bar. Several people can lend the same computer to
their own servers; bots take turns on its screen. Bots can also share sign-ins: turn on **Shared sign-ins** for the
bots that should use the same logged-in browser.

## Stuff you do in Openpals

- **Chat with a bot like a contact.** One chat per bot and a flat list of bots, with no built-in bot you can't
  remove.
- **Hand off work that repeats.** "Every weekday at 8, check my calendar and inbox and send me a brief." An automation
  can run on a schedule (daily, weekly, every few hours, or cron in a time zone you pick), when another app calls its
  webhook, or when something happens in a connected app: a new pull request on GitHub, a Slack message, a Gmail email,
  a Linear issue. App events arrive through Composio's live channel, so your server needs no public address. The
  result lands in the bot's chat.
- **Let bots work as a team.** Any bot can hand work to a teammate or ask one a question, and, with your approval,
  add a bot, suggest a team setup or set up a group chat.
- **Open what bots make.** PDF, Word and Excel files open right in the chat, next to tables, code and pictures.
- **Connect your apps.** Gmail, Calendar, Slack, GitHub, Notion and hundreds more through Composio, or any MCP
  server you run yourself. You choose which bots may use which app.
- **Keep bots working while your laptop sleeps.** Move them to an always-on server in one step, then use them from
  the desktop app, a browser or your phone.
- **Bring your bots over.** **Move from Grok Bot** brings the bots you made there. Each one writes down its own setup
  (instructions, skills, routines and memories), and Openpals rebuilds it here. Routines arrive paused and one-time
  routines stay one-time. One that started on a GitHub, Slack, Linear or email event comes back as an app-event
  automation. What the bots knew about you goes into team memory once, and you see which apps to connect again.
- **Teach a task once.** The first time a bot does a computer task it is recorded; ask the same thing again and it
  repeats it without the AI, finding each button by what it is, not where it was. Built on
  **[agent-steps](https://github.com/Legalcap/agent-steps)**, our open-source package for any agent.

## A look inside

The whole app shares one design: the same pill buttons, chips and soft greys in every skin, in light and dark, and
with the system's Increase contrast setting on.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/bots.png" alt="The Researcher's chat: your request for offsite venues near Lisbon in a blue bubble, and its answer with a table of three venues and a link to offsite-venues.xlsx" width="100%">
      <br>
      <sub><b>A flat list of bots.</b> Each bot keeps one chat, and replies can carry tables, files and code.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/file-viewer.png" alt="offsite-venues.xlsx open in the app's preview, with Shortlist and Costs (EUR) sheet tabs, a search box and the venue rows" width="100%">
      <br>
      <sub><b>Files open in the app.</b> Spreadsheets with their sheet tabs, PDFs with zoom, and Word pages.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/automations.png" alt="The Automations page in list view, with an All bots filter, a List and Calendar switch and a blue New button: nine automations across the bots, among them a weekday morning brief, a weekly digest at 16:00 Portugal time, a New signup webhook, and a paused automation that runs when a pull request event happens in GitHub" width="100%">
      <br>
      <sub><b>Automations in plain words.</b> A schedule, a webhook, or an event in a connected app, each with a bot that runs it.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/model-picker.png" alt="The model menu open in the Developer's chat: the bot's model checked, a choice between this thread only and the bot's default, more Claude models, an Effort setting, a local model option, and links to model providers and API keys" width="100%">
      <br>
      <sub><b>Any model you already pay for.</b> Each bot picks its own engine, model and thinking level.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/where-bots-live.png" alt="The first-run window: choose this computer or add a server with a Boat key or SSH" width="100%">
      <br>
      <sub><b>Pick where your bots live.</b> This computer, or a server the app sets up for you with a Boat key or SSH.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/phone.png" alt="Two phone screens in dark mode: the bot list with the Planner, a blue star, on top and six bots below, and the Planner's chat with your question in a blue bubble and the morning brief across the full width" width="100%">
      <br>
      <sub><b>On your phone too.</b> The same bots in a browser or the paired phone app, in light or dark.</sub>
    </td>
  </tr>
</table>

<img src="docs/assets/screenshots/connect-apps.png" alt="The Apps window: a search box, an MCP servers button, category chips with All chosen, and Google Calendar, Google Sheets, Google Docs, Notion, GitHub, Linear, Sentry, Jira, Slack and Gmail, each with Connect" width="100%">

<p align="center"><sub><b>Connect an app once,</b> then choose which bots may use it. Your own MCP servers sit next to the catalog.</sub></p>

## Why Openpals

Hosted AI helper apps have shown that a personal team of AI helpers is useful. They also live on someone else's
servers, on someone else's plan, with your data in someone else's account. Openpals is the open-source take: the same
idea, on machines you control, with your own keys.

It runs on the agent CLIs you already use. Claude Code and Codex are the main engines, and Cursor, OpenCode, Gemini,
GitHub Copilot and several others plug in the same way. When a better model ships, your bots can switch to it
without moving anywhere.

It stays simple on purpose. Openpals is a fork of [OpenMausBot](https://github.com/milind-soni/OpenMausBot) by
Milind Soni, cut down to feel like a messaging app: no thread lists, no departments, no places switcher, no hosted
cloud, plans, promos, telemetry or private desktops. Updates come only from this repository's releases: the Mac app
looks for one soon after it opens and every 6 hours (you can turn that off in Settings), and nothing downloads until you
choose **Update and restart**. Removed features are deleted from the code, not hidden.

## Three little stories

**The Monday brief.** You asked the Planner for a routine at 8:00 on weekdays. It reads the calendar, skims the inbox,
asks the Researcher how the venue search is going, and posts five lines before you've had coffee.

**The laptop that closed.** You started an inbox sweep at your desk and closed the lid for a train ride. The bots
live on a small always-on server, so the sweep finished anyway, and the summary was waiting on your phone when you
sat down.

**The bug that fixed itself overnight.** A Developer bot noticed a failing signup test, found the renamed button
and handed the fix to T3 Code on a dev machine with `t3 thread start`. In the morning there was a pull request
waiting. (That last hop is a personal setup, not a built-in feature. Bots can run any command you allow.)

## Where things stand

| ✅ Works today | 🚧 Being wired up | 💭 Ideas |
| --- | --- | --- |
| • One chat per bot, a flat bot list<br>• Engines: Claude Code, Codex, Cursor, OpenCode, Gemini, GitHub Copilot and more<br>• Automations on daily, weekly, interval or cron schedules (with a time zone), on a webhook, or on an event in a connected app<br>• Memory and skills per bot<br>• Apps through Composio (project or personal key) and your own MCP servers<br>• Group chats with several bots<br>• PDF, Word and Excel files open in the app<br>• Approvals before risky actions<br>• Always-on server set up from the app (Boat or SSH) or with a one-line installer<br>• A cloud desktop and browser per bot on Boat<br>• A work computer per bot: your server, or any computer of yours lent from anywhere<br>• Shared sign-ins between bots with one switch<br>• A Mac at home as the always-on brain, reached from your laptop and phone through Tailscale<br>• Phone pairing with a one-time link, and notifications<br>• Voice calls and dictation<br>• Ten space-shaped bot mascots with moving faces, light and dark looks<br>• A signed Mac app that checks for updates by itself<br>• Server keys kept outside the data folder (environment, a secrets file, systemd credentials or Docker secrets)<br>• Moving bots over from Grok Bot: instructions, skills, routines and memories<br>• 16 interface languages | • Finishing translations: German, French, Hindi and Ukrainian are under half done<br>• Notarized Mac releases (the release script is ready; it needs an Apple Developer ID)<br>• Finishing the rename: some deeper docs and the headless command's install steps still say OpenMausBot | • Image generation in chat<br>• Email on any mail host, not only Gmail<br>• Meeting notes<br>• More voices |

<sub>Translation coverage comes from <code>pnpm i18n:check</code>. Ideas are things worth considering, not promises.</sub>

## Getting started

### I want to try it on my computer

On a Mac with Apple silicon:

1. [Download **Openpals-mac-arm64.zip**](https://github.com/borjasolerme/Openpals/releases/latest), open it and drag
   **Openpals** to **Applications**. Run it from Applications, not from Downloads: macOS keeps a downloaded app that runs
   elsewhere in a hidden temporary copy, and its screen permissions don't stick.
2. The first time, right-click Openpals → **Open**. The app is signed but not yet notarized by Apple, so macOS asks
   once; if it still refuses, choose **Open Anyway** in System Settings → Privacy & Security. If you open it from
   somewhere else, Openpals offers to move itself to Applications.
3. To let bots use this Mac's screen, allow **Accessibility** and **Screen Recording** for Openpals in System Settings →
   Privacy & Security. After replacing the app by hand, remove the old Openpals entries there and turn the new one on.
4. Openpals looks for a new version soon after it opens and every 6 hours, and asks before it installs anything
   (**Settings → General → Check for updates automatically** turns that off). **Check for updates** in the same place,
   or Openpals → Check for Updates…, checks by hand. It installs a download only if it is signed by the same developer.

To build it yourself instead:

You need macOS (Linux is in beta), **Node 24+**, **pnpm**, and at least one agent CLI installed and signed in:
[`claude`](https://claude.com/claude-code) or [`codex`](https://github.com/openai/codex). Then build the desktop
app:

```bash
git clone https://github.com/borjasolerme/Openpals && cd Openpals
corepack pnpm@10.33.0 install
pnpm package:mac        # or: pnpm package:linux
```

The app lands in `release/`. Open it, keep **This computer**, sign in to your AI, and create your first bot. A Mac
build is notarized when Apple credentials are set in the environment; [docs/releasing-mac.md](docs/releasing-mac.md)
explains `pnpm release:mac`, which refuses to finish without notarization.

### I want my bots always on

Open the app, choose **Add a server**, and pick one:

- **Boat.** Paste a [Boat](https://boat.dev) API key. The app creates a cloud computer that stays on and installs
  Openpals on it.
- **Your own server.** Type the `user@address` of an Ubuntu or Debian server. The app logs in with this computer's
  SSH key and installs Openpals.

Or run the installer on the server yourself:

```bash
curl -fsSL https://raw.githubusercontent.com/borjasolerme/Openpals/main/scripts/install-server.sh | bash -s --
```

Without `--public-url` it serves `https://<public-ip>.sslip.io` through Caddy (ports 80 and 443 must be open). With
`--public-url https://your-address` it uses an HTTPS address you already have, and `--label "My server"` names it.
Either way it installs Openpals as the `openpals` service, creates `/etc/openpals/secrets.env` for API keys you'd
rather keep outside the data folder, and prints a one-time pairing link to paste into the app. For Tailscale and other
options, see [docs/deploy-vps.md](docs/deploy-vps.md).

### I want to hack on it

Read [CONTRIBUTING.md](CONTRIBUTING.md) first; it's short. Then run the server and the app from source with the
quick start below. Changes to the server or a conversation get checked against an isolated fixture with a fake
engine, never your real data: see [docs/verification/README.md](docs/verification/README.md).

## Quick start

**Once:**

```bash
# Node 24+ and pnpm 10.33.0
git clone https://github.com/borjasolerme/Openpals && cd Openpals
corepack pnpm@10.33.0 install
```

**Every day:**

```bash
# the Openpals server → 127.0.0.1:8799
pnpm dev:server

# the app in a browser → http://127.0.0.1:5199
pnpm dev

# or the desktop shell around the dev app
pnpm dev:desktop
```

**Before a pull request:**

```bash
pnpm typecheck
pnpm test:unit
pnpm test:e2e
```

## Architecture

```
┌──────────────────┐   ┌──────────────┐   ┌──────────────┐
│  Desktop app     │   │  Phone       │   │  Browser     │
│  (Electron)      │   │  (paired)    │   │              │
└────────┬─────────┘   └──────┬───────┘   └──────┬───────┘
         └────────────────────┼──────────────────┘
                              │  HTTPS + pairing link
                 ┌────────────▼─────────────┐
                 │  Openpals server (Node)  │
                 │  bots · chats · routines │
                 │  memory · skills · MCP   │
                 │  sessions · pairing      │
                 └──────┬─────────────┬─────┘
                        │             │
          ┌─────────────▼───┐   ┌─────▼──────────────────────┐
          │  Engines        │   │  Apps and computers        │
          │  Claude Code    │   │  Composio · MCP servers    │
          │  Codex · Cursor │   │  this computer · Boat      │
          │  OpenCode · …   │   │  cloud desktops · VMs      │
          └─────────────────┘   └────────────────────────────┘
```

The server owns the bots and their state; every screen, on any device, is a window onto one server.

<details>
<summary>Component map</summary>

| Path | What lives there |
| --- | --- |
| `src/` | The React app: chats, bot list, settings, automations, onboarding |
| `electron/` | The desktop shell, including server setup over Boat (`boat-setup.mjs`) and SSH (`ssh-setup.mjs`) |
| `server/` | The Node server: bots, chats, routines, memory, MCP, Composio, approvals, pairing |
| `server/drivers/` | One driver per engine (Claude Code, Codex, and the ACP engines in `acp/`) |
| `shared/` | Wire types shared by the app and the server |
| `companion/` | The opt-in sidecar that serves paired devices |
| `scripts/install-server.sh` | The one-line server installer |
| `apps/docs/` | The documentation site |
| `skills/`, `evals/` | Built-in skills and the evaluation suite |

</details>

## Going further

- **[Self-hosting on a VPS](docs/deploy-vps.md)**: the one-command install, Docker, Tailscale, updates and backups.
- **[Keeping server keys out of the data folder](docs/self-hosting.md#keeping-keys-out-of-the-data-folder)**:
  environment variables, a secrets file, systemd credentials or Docker secrets, and `openpals secrets move` for a
  server that has keys in `config.json`.
- **[Routine schedules](docs/routine-schedules.md)**: how daily, interval and cron routines run.
- **[Memory](docs/memory.md)**: what bots remember, and how to edit it or make them forget.
- **[Composio](docs/composio.md)** and **[custom MCP servers](docs/custom-mcp-servers.md)**: connecting apps.
- **[Custom engines](docs/custom-engines.md)**: plugging in another agent CLI.
- **[Phone web app](docs/phone-web-app.md)**: using your bots from your phone.
- **[Localization](docs/localization.md)**: adding or finishing a language.
- **[Releasing the Mac app](docs/releasing-mac.md)**: signing, notarization and the release workflow.
- **[agent-steps](https://github.com/Legalcap/agent-steps)**: the open-source package behind saved steps, as an MCP
  server or npm library for Claude Code, Codex, Cursor or your own agent.

<details>
<summary>Configuration</summary>

- Everything lives in one data folder on the machine the server runs on, `~/.openpals`: bots, chats, memory,
  routines and `config.json`. Back up that folder and you've backed up your bots.
- A server can keep its API keys outside that folder: environment variables come first, then the file named by
  `OPENPALS_SECRETS_FILE`, systemd credentials and Docker secrets, then `config.json`. Keys set that way show as
  **Set outside the app** in Settings.
- Coming from an OpenMausBot build? The old names keep working: `~/.openmausbot` stays the data folder as long as
  `~/.openpals` doesn't exist, `OMB_` settings work next to `OPENPALS_` ones, and `openmausbot://` links open like
  `openpals://` links.
- Engines sign in with their own CLIs (`claude`, `codex`, …), so your bots run on the plans you already have.
- Composio takes a project key (`ak_…`) in **Settings → API keys**, or a personal key (`ck_…`) during the first run.
  Automations that start on an app event need the project key. MCP servers are added in **Apps → MCP servers**.
- The installer takes `--public-url https://…` for an address you already have and `--label "…"` for the name the
  app shows.

</details>

<details>
<summary>Common dev commands</summary>

```bash
pnpm dev:server          # the server, from source
pnpm dev                 # the app, from source
pnpm dev:desktop         # the Electron shell
pnpm typecheck           # TypeScript for the app and the server
pnpm lint                # oxlint
pnpm test:unit           # fast tests
pnpm test:e2e            # end-to-end tests against fixture servers
pnpm i18n:check          # translation coverage per language
pnpm docs:dev            # the documentation site
pnpm package:mac         # build the macOS app into release/
pnpm package:linux       # build the Linux app into release/
```

</details>

## Community

Found a bug or have an idea? Open an issue at
[github.com/borjasolerme/Openpals/issues](https://github.com/borjasolerme/Openpals/issues). Pull requests are
welcome: read [CONTRIBUTING.md](CONTRIBUTING.md), follow the [code of conduct](CODE_OF_CONDUCT.md), and report
security problems privately as described in [SECURITY.md](SECURITY.md).

## What it is not

- Not a hosted service. There is no Openpals cloud, account or plan.
- Not a new AI model. Your bots think with the engines you already use.
- Not a workflow builder. You talk to bots; there is no canvas of boxes and arrows.
- Not a team chat for people. It's your bots and you.
- Not finished. Some languages are half translated, and on Linux you build it yourself for now.

**What it is:** a small, open-source chat app that gives you a team of AI bots that keep working on your own
computer or server.

## Credits

Built on [OpenMausBot](https://github.com/milind-soni/OpenMausBot) © 2026 Milind Soni and OpenMausBot
contributors, and the third-party work listed in [NOTICE](NOTICE). Changes in this fork © 2026 Borja Soler.

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for attributions and [LICENSING.md](LICENSING.md) for
details. OpenMausBot's source-available `enterprise/` folder is not part of Openpals.

Packaged Cua Driver components keep their upstream MIT, SIL OFL 1.1, MPL-2.0 and other terms; their notices,
license texts and SBOM are in [`third_party/cua-driver/`](third_party/cua-driver/).

Openpals is an independent project. It is not affiliated with or endorsed by Milind Soni or the OpenMausBot
project, xAI, Meta, OpenAI or Manus. "OpenMausBot", "MausBot", "Grok", "Muse", "dots" and "Cue" are trademarks
of their respective owners.

---

<p align="center"><sub>Openpals · Apache 2.0 · Made for people who want their AI helpers on their own machines.</sub></p>
