import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WireMessage as Message } from "../../shared/wire.ts";
import type { RequestAuth } from "../request-auth.ts";
import "../server-line-packs.ts";
import { createComputerCards } from "./computer-cards.ts";

const OWNER = { kind: "session", scopes: ["admin", "client"] } as unknown as RequestAuth;
const GUEST = { kind: "session", scopes: ["client"] } as unknown as RequestAuth;
const ASKER = { bot: { name: "Luna" }, threadId: "t" };

let messages: Message[];
let parked: boolean;
let accepted: boolean;
const patchTask = vi.fn();
const answer = vi.fn((_thread: string, _message: string, _text: string) => parked);
const followCard = vi.fn();
const cards = createComputerCards({
  store: {
    messagesFor: () => messages,
    appendMessage: (_thread, message) => { const row = { ...message, id: `m${messages.length}`, at: 0 } as Message; messages.push(row); return row; },
    patchMessage: (_thread, id, patch) => { messages = messages.map((row) => (row.id === id ? { ...row, ...patch } : row)); },
    patchTask,
  },
  accepted: () => accepted,
  computer: (id) => (id === "mac" ? { name: "MacBook", online: true } : id === "asleep" ? { name: "Mini", online: false } : null),
  language: () => "es",
  answer, followCard,
  threadVisible: () => true,
});
const card = (index = 0) => messages[index]!.connector!;
const act = (action: string, computerId?: unknown, auth = OWNER, index = 0, method = "POST") =>
  cards.route(action, method, { auth, botId: "luna", threadId: "t", message: messages[index]!, computerId });

beforeEach(() => { messages = []; parked = true; accepted = true; vi.clearAllMocks(); });

describe("a bot's card for the computer the person is on", () => {
  it("asks in the person's language with the bot's reason, and says whether a drive is needed", () => {
    expect(cards.request(ASKER, { reason: "  Copiar tus\n subrayados ", files: true })).toEqual({ posted: true });
    expect(messages[0]!.text).toBe("Luna te pide usar el ordenador en el que estás.");
    expect(card()).toMatchObject({ source: "computer", label: "Tu ordenador", status: "required", description: "Copiar tus subrayados", files: true });
  });

  it("is refused where more than one person signs in", () => {
    accepted = false;
    expect(cards.request(ASKER, {})).toMatchObject({ status: 409 });
    expect(messages).toEqual([]);
  });

  it("gives this conversation alone that computer, and the turn that asked carries on once", () => {
    cards.request(ASKER, { files: true });
    expect(act("resume", "mac")).toEqual({ status: 200, body: { resumed: true } });
    expect(patchTask).toHaveBeenCalledExactlyOnceWith("luna", "t", { lentComputerId: "mac", surface: "cloud", surfaceSource: "user" });
    expect(card()).toMatchObject({ status: "connected", label: "MacBook", computerId: "mac", resumed: true });
    expect(answer.mock.calls[0]![2]).toMatch(/let you use MacBook.*folders and drives/s);
    expect(act("resume", "mac")).toEqual({ status: 200, body: { resumed: true } });
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("tells a turn that parks after the yes what was answered", () => {
    parked = false;
    cards.request(ASKER, {});
    expect(act("resume", "mac").body).toEqual({ resumed: false });
    expect(cards.parkedAnswer(card())).toMatch(/let you use MacBook/);
  });

  it("only takes a computer that is lent and online, from the owner", () => {
    cards.request(ASKER, {});
    expect(act("resume", "mac", GUEST).status).toBe(403);
    expect(act("resume", "other").status).toBe(404);
    expect(act("resume", "asleep").status).toBe(409);
    expect(act("resume").status).toBe(404);
    expect(patchTask).not.toHaveBeenCalled();
    expect(card().status).toBe("required");
  });

  it("carries on without it when the person says not now, and a later yes is refused", () => {
    cards.request(ASKER, {});
    expect(act("dismiss")).toEqual({ status: 200, body: { dismissed: true } });
    expect(answer.mock.calls[0]![2]).toMatch(/did not let you use/);
    expect(act("resume", "mac").status).toBe(409);
  });

  it("shows one open card: asking again replaces it, and the waiting turn follows", () => {
    cards.request(ASKER, {});
    cards.request(ASKER, { reason: "Otra vez" });
    expect(card(0)).toMatchObject({ dismissed: true, superseded: true });
    expect(followCard).toHaveBeenCalledExactlyOnceWith("t", "m0", "m1");
    expect(cards.parkedAnswer(card(0))).toBeNull();
  });

  it("tells an older app, which only knows how to open a sign-in page, where to open the chat", () => {
    cards.request(ASKER, {});
    expect(act("authorize")).toMatchObject({ status: 409, body: { error: expect.stringContaining("Abre este chat en Openpals") } });
  });
});
