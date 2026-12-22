import assert from "node:assert/strict";
import test from "node:test";

import { chatLinkFrom, chatLinkFromCommandLine, createChatLinkQueue, threadLink } from "./chat-link.mjs";
import { FORMER_URL_SCHEME } from "./former-names.mjs";

const THREAD_LINK = "openpals://thread/2633ea27-cc9d-4690-97bf-aca853eca4c6?bot=1f72ec75-821b-44a5-a7a3-93ff64276c7d";
const BOT_LINK = "openpals://bot/1f72ec75-821b-44a5-a7a3-93ff64276c7d";

test("recognizes the links Copy link and a dashboard make", () => {
  assert.equal(chatLinkFrom(THREAD_LINK), THREAD_LINK);
  assert.equal(chatLinkFrom(BOT_LINK), BOT_LINK);
  assert.equal(chatLinkFrom(` ${BOT_LINK}\n`), BOT_LINK);
  assert.equal(chatLinkFrom("Openpals://Bot/abc"), "Openpals://Bot/abc");
});

test("a conversation's own link is one the app opens", () => {
  assert.equal(threadLink({ botId: "b 1", threadId: "t/1" }), "openpals://thread/t%2F1?bot=b+1");
  const message = threadLink({ botId: "b1", threadId: "t1", messageId: "m1" });
  assert.equal(message, "openpals://thread/t1?bot=b1&message=m1");
  assert.equal(chatLinkFrom(message), message);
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

test("a held link reaches only the page it is for: this computer's, or the server whose inbox was clicked", () => {
  const sent = [];
  let shown = "local";
  const links = createChatLinkQueue({ initial: "openpals://thread/a", send: (_win, channel, link, origin) => {
    if ((origin ?? "local") !== shown) return false;
    sent.push([channel, link]);
    return true;
  } });
  shown = "https://mini.example";
  links.deliver({});
  assert.deepEqual(sent, [], "a link from outside never reaches a server's page");
  shown = "local";
  links.deliver({});
  links.deliver({});
  assert.deepEqual(sent, [["chat:open", "openpals://thread/a"]], "once");
  links.hold("openpals://thread/b", "https://mini.example");
  links.deliver({});
  assert.equal(sent.length, 1);
  shown = "https://mini.example";
  links.deliver({});
  assert.deepEqual(sent[1], ["chat:open", "openpals://thread/b"]);
});
