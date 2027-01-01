# A bot asks for the computer the person is on

```sh
node --experimental-strip-types scripts/verify-computer-request.ts
```

Open the printed `previewUrl`: the real app against a disposable server, with the
real lending client behind a stand-in for the desktop's bridge. Nothing reads or
controls this computer. macOS's two permissions are played: opening a pane gives
that permission two seconds later. `OPENPALS_VERIFY_LANGUAGE` picks the language
(`es` by default).

Make the bot ask, from the page's console:

```js
await fetch("/__fixture/ask", { method: "POST", body: JSON.stringify({ text: "Copy my highlights", reason: "To read your Kindle highlights.", files: true }) })
```

- **Allow** shows the two permissions; after the second one the card offers the
  folder or Kindle, then the bot goes on and the card reads as connected.
- **Not now** sends the bot on without the computer.
- After `delete window.ogb`, a new card is what a phone or a browser shows: where
  to open the chat, or a connected computer to use instead.
- The bot's panel → Computer → where it works has the same computer as a row:
  **Use**, the permissions inside the row, folders and Pause. "Fixture mini" is another computer, lent without its Chrome.

The native macOS permission prompts and Openpals' own confirmation dialog need a
packaged desktop app; `electron/permission-watch.node-test.mjs` and
`electron/lending-dialogs.node-test.mjs` cover their logic.
`server/surface-pins.e2e.test.ts` covers the request, both answers and the
conversation's computer through the real server.
