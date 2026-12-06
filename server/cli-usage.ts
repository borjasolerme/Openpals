export { HEADLESS_VERBS as HEADLESS_VERB_NAMES } from "./headless/args.ts";

export const HEADLESS_USAGE = `Drive a running workspace (scripts, CI, other agents):
  openpals doctor                    check the server answers and an engine is ready
  openpals doctor --host             check this Linux machine can run a server (exit 7 if not)
  openpals bots | channels | models  your bots, your rooms, the engines and their models
  openpals run BOT "do this"         give a bot one job and wait until it and every teammate it asked are done
  openpals send BOT "text"           send one message and return at once
  openpals wait BOT                  wait on work already running
  openpals messages BOT              the latest messages of a conversation
  openpals interrupt BOT [--tree]    press Stop (--tree: and every teammate on its job)
  openpals export BOT --out DIR      write a job's transcripts, files and screens to DIR
  openpals events [--job THREAD]     the server's live events as JSON lines
  openpals team apply FILE           make the workspace match a team file (team export writes one)
  openpals engine set claude --key-env ANTHROPIC_API_KEY   give it an engine without a screen
  openpals connect URL --code CODE --out FILE              get a token for a workspace elsewhere
  openpals token create NAME --out FILE [--expires 90d]    a token for CI that ends on its date (token list, token revoke ID)
  openpals new-bot | new-channel | set-model | edit | mcp

  Server: --url URL (or OPENPALS_URL), --port N (or OPENPALS_PORT), else this computer's.
  Token: OPENPALS_TOKEN or --token-file FILE. --json prints one JSON document;
  progress goes to stderr (--quiet drops it). openpals help VERB for the details.`;

export const USAGE = `openpals — your team of AI bots, ready in a few steps (openpals, its name before, works too)

  openpals                            set up once, then open your workspace
  openpals setup [--data-dir DIR]
  openpals start [the same options as serve]
  openpals serve [--port 8799] [--data-dir DIR] [--label NAME]
                 [--public-url https://host] [--tailscale | --domain HOST] [--no-pair]
  openpals pair  [--label NAME] [--client] [--phone ios|android] [--ttl 24h]
                 [--public-url https://host]
  openpals sessions [revoke ID]
  openpals status
  openpals access list | add EMAIL [--chat-only] | remove EMAIL
  openpals service install [--domain HOST | --tailscale] [--port N] [--data-dir DIR] | uninstall
                 [--sentinel]   (the health scan below, every two minutes, instead of the server)
  openpals sentinel [--data-dir DIR] [--out DIR] [--once] [--json]   (read-only health scan; see --help)
  openpals browser install [--with-deps] | status
  openpals secrets move --secrets-file PATH | rekey-logins   [--dry-run] (see secrets --help)
  openpals fleet init --domain HOST [--operator USER] | create NAME --admin EMAIL [--member EMAIL] [--brand FILE]
                 [--anthropic-key-file FILE] [--cap USD] [--memory 1G]
               | list | users NAME add|remove EMAIL [--chat-only] | suspend NAME | resume NAME
               | delete NAME --yes [--keep-data] | upgrade   (all take --dry-run)
               | agent [--socket PATH] [--group USER]   (root; installed by init --operator)

setup   choose AI access and optional phone access; keep existing bots and chats
start   same as openpals: use your saved settings and open the workspace
serve   starts the server without prompts and prints a pairing link + QR code
pair    mints a pairing code against a running server (--client: chat only;
        --ttl keeps it open up to 24h, still single use)
sessions lists paired devices; "sessions revoke ID" signs one out
status  what the server says about itself
access  the sign-in list a hosted workspace narrows to: an address or
        @domain; --chat-only gives chat and approvals without settings.
        Takes effect at once, no restart.
service keep the server running across reboots: writes a systemd unit
        (Linux) or a launchd agent (macOS) for the same serve options and
        prints the commands that install it. Run it from a permanent
        checkout of the source.
browser install: the bots' browser engine (agent-browser, pinned) into the
        data dir, and Chrome for Testing into the user's browser cache.
        --with-deps also installs
        the Linux libraries Chrome needs (run as root once). Then run
        browser install as the user running serve, from that user's home.
        status: what the current user and data directory have.
fleet   many client workspaces on one Linux server, each its own account,
        service, data folder, brand, sign-in list and keys at NAME.HOST
        behind the system Caddy. Plans are printed unless run as root;
        --dry-run always prints. Install the package permanently first.
        init --operator USER also installs the fleet agent, a root service
        on a Unix socket only USER may open, so the workspace running as
        USER manages the others from Settings → Installations.

--tailscale  serve over your tailnet: Tailscale terminates HTTPS and the
             link uses this machine's MagicDNS name (needs Tailscale signed in
             and HTTPS certificates enabled for the tailnet)
--domain     serve at https://HOST on your own domain: a pinned Caddy is
             downloaded once and run alongside the server, and gets the
             certificate itself. Point the domain's DNS at this machine and
             open ports 80 and 443.

--no-open   do not open a browser window
--no-pair   skip phone setup and do not print a pairing code
--local     start locally this time, ignoring saved remote-access settings

${HEADLESS_USAGE}

\`openpals\` above is \`node --experimental-strip-types server/openpals.ts\` (or \`pnpm openpals\`)
run from a checkout of the source. Node 24+ is required.
`;
