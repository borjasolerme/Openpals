# Routine checks and read-and-draft runs

How to see a routine with checks and `read-and-draft` access work without a real
Google account, a model or the Electron app.

## The end-to-end scenario

```sh
pnpm exec vitest run --project e2e server/routine-checks.e2e.test.ts
```

It launches the same isolated fixture as `control-openpals launch`: a temporary home
and data directory and the fake Claude CLI. It points the fixture at
`server/testing/fake-connected-apps.ts`, a loopback stand-in for the
connected-apps service that answers Composio's Gmail and Calendar tools from
`server/testing/fixtures/`. It makes one ordinary bot and one routine of its own
with `checks: ["calendar", "mail"]` and `access: "read-and-draft"`.

Expected:

- Nothing else is made: the routine list holds only that routine.
- With nothing connected, a check reads nothing and starts no turn.
- New mail and a meeting with other people become **one** run. Its prompt
  holds the mail and the invite in records blocks, and forged markers are
  defused. It runs at `--permission-mode default`, and its system prompt has no
  memory or recent work.
- In that run, the fake CLI tries to send, post to another app, draft to a
  stranger, draft twice and read. Only one reply draft to the thread's sender
  and the read reach the service. No card is shown, and the refusals are in the
  decision log. The run mounts only `agents`, `composio` and Openpals'
  answerer, and Gmail's answer reaches it as records. A later ordinary turn's
  conversation search does not find the run.
- The same mail again is nothing new: there is no second turn.

## Unit tests

`server/routine-checks-engine.test.ts` covers the routine engine with checks:
quiet ticks, one batched run, overlap, catch-up, wake times, backoff, the daily
cap, busy bots, Run now, and a saved routine that still names `deliver`. The
others:

- `server/host/routine-checks.test.ts`, `server/host/check-plan.test.ts` and
  `server/host/check-prompts.test.ts`: the checks, planner and prompts;
- `server/connected-reads.test.ts` and `server/records-block.test.ts`: the
  readers and the sanitiser;
- `server/read-and-draft.test.ts`: the fence;
- `server/routes/presence.test.ts`: the owner's time zone and language;
- `src/lib/automations.test.ts`: the Automations row.

Not verified this way: a real Google account. The Composio slugs and answer
shapes follow its documentation and the fixtures.

## Watches

A watch is the fields a bot fills in (`trigger watch={...}`) instead of writing
a script; Openpals writes the program from it (`server/routine-watch.ts`), so it
is tested, approved and falls back like any script.

```sh
pnpm exec vitest run --project e2e server/routine-watch.e2e.test.ts
pnpm exec vitest run --project unit server/routine-watch.test.ts
```

The scenario runs against the same loopback Composio stand-in. Expected:

- Saving the watch runs its test once: one `GMAIL_FETCH_EMAILS` call with
  `max_results: 20`, `scriptTest.ok`, and no run.
- Its first Run now only notes the mail that is there and stays quiet.
- New unread mail it has not seen becomes one run whose prompt holds it; read
  mail and mail seen before are left out.
- A Gmail error is a failed check with `checkTrouble`; the second in a row has
  the bot do the job without the watch; a working check clears both.

The unit tests cover `new_items`, `diff`, `crossed` and `stale`, paging, the
filters, the refusals, and that an account name never becomes code.

## Servers the person added, and routines that must have a check

```sh
pnpm exec vitest run --project e2e server/routine-check-need.e2e.test.ts
pnpm exec vitest run --project unit server/routine-check-need.test.ts server/host/routine-script-servers.test.ts server/automation-ideas.test.ts
```

The scenario adds two loopback MCP servers: `linear`, and `composio-personal`,
which answers as Composio does. The built-in connected apps stay unset.
Expected:

- A bot's half-hourly routine with neither a check nor a `no_check_reason` is
  refused, and nothing is saved. With a reason it is saved, and its card shows
  the reason.
- A watch on `linear` notes what is there with no turn, then wakes the bot with
  the one new issue.
- A Gmail watch is read through `composio-personal`. A script that calls a tool
  which writes, on either server, fails its test, and no call reaches the server.
- A routine whose last week was 12 runs, 10 with nothing to tell, gets
  `idleRuns` and one "check" idea. A yes sends the request to its bot, and once
  the bot adds a watch, `idleRuns` and the reason are gone.
