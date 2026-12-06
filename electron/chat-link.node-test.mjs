import assert from "node:assert/strict";
import test from "node:test";

import { chatLinkFrom, chatLinkFromCommandLine } from "./chat-link.mjs";
import { FORMER_URL_SCHEME } from "./former-names.mjs";

const THREAD_LINK = "openpals://thread/2633ea27-cc9d-4690-97bf-aca853eca4c6?bot=1f72ec75-821b-44a5-a7a3-93ff64276c7d";
const BOT_LINK = "openpals://bot/1f72ec75-821b-44a5-a7a3-93ff64276c7d";

test("recognizes the links Copy link and a dashboard make", () => {
  assert.equal(chatLinkFrom(THREAD_LINK), THREAD_LINK);
  assert.equal(chatLinkFrom(BOT_LINK), BOT_LINK);
  assert.equal(chatLinkFrom(` ${BOT_LINK}\n`), BOT_LINK);
  assert.equal(chatLinkFrom("Openpals://Bot/abc"), "Openpals://Bot/abc");
});

test("recognizes a link copied before the rename", () => {
  const thread = THREAD_LINK.replace("openpals://", `${FORMER_URL_SCHEME}://`);
  assert.equal(chatLinkFrom(thread), thread);
  assert.equal(chatLinkFrom(`${FORMER_URL_SCHEME}://bot/abc`), `${FORMER_URL_SCHEME}://bot/abc`);
  assert.equal(chatLinkFrom(`${FORMER_URL_SCHEME}://cloud`), null);
  assert.equal(chatLinkFromCommandLine(["/usr/bin/openpals", "--no-sandbox", thread]), thread);
});

test("leaves every other link to its own handler", () => {
  for (const other of [
    "openpals://cloud",
    "openpals://organization",
    "openpals://install?url=https://github.com/a/b/team.md",
    "openpals://threads/abc",
    "openpals://bots/abc",
    "https://example.com/openpals://bot/abc",
    `openpals://bot/${"x".repeat(1024)}`,
    undefined,
    42,
  ]) assert.equal(chatLinkFrom(other), null);
});

test("finds the link among a second launch's arguments", () => {
  assert.equal(chatLinkFromCommandLine(["/usr/bin/openpals", "--no-sandbox", THREAD_LINK]), THREAD_LINK);
  assert.equal(chatLinkFromCommandLine(["/usr/bin/openpals", "--no-sandbox", BOT_LINK]), BOT_LINK);
  assert.equal(chatLinkFromCommandLine(["/usr/bin/openpals", "openpals://cloud"]), null);
});
