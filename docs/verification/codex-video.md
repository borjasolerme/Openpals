# Watching video on Codex

A bot on a ChatGPT sign-in whose model hears audio gets one app of the
account's Codex catalog, Video Understanding. It returns a clip's frames and
the sound of the same seconds in one result. Every other app stays off. So does
this one for a bot limited to chosen tools, a ChatGPT plan or company key, a
local or custom provider, and background text.

```sh
pnpm exec vitest run --project unit server/drivers/codex-video-tool.test.ts server/drivers/codex.test.ts
```

The tests prove the settings Codex is started with. Only a signed-in Codex can
prove the rest. In a throwaway folder with an `OPENPALS_DATA_DIR` of its own,
run one turn through `CodexDriver` on a clip made for the check: a colour
change, and a spoken phrase that starts with it. Ask what is said, when, and
which colour shows. The file name and the prompt must not give the phrase away.

A local clip is uploaded to the account's ChatGPT storage to be watched. An
account without the app gets no tool and no error.
