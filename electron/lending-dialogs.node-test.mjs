import assert from "node:assert/strict";
import test from "node:test";

import { createLendingDialogs, serverAccessDetail } from "./lending-dialogs.mjs";
import { lendingWords } from "./lending-dialog-words.mjs";

const lendingDetail = (device) => lendingWords("en").lend(device).detail;

function fakeDialog({ response = 1, picked = { canceled: true, filePaths: [] } } = {}) {
  const calls = [];
  return {
    calls,
    dialog: {
      showOpenDialog: async (...args) => { calls.push(["open", ...args]); return picked; },
      showMessageBox: async (...args) => { calls.push(["message", ...args]); return { response }; },
    },
  };
}
const liveWindow = () => ({ isDestroyed: () => false });
const named = async (folders) => folders.map((folder) => ({ ...folder, name: folder.path.split("/").pop() }));

test("a picked folder is checked and lent read only; a cancelled picker lends nothing", async () => {
  const win = liveWindow(), checked = [];
  const validate = async (folders) => { checked.push(folders); return named(folders); };
  const cancelled = fakeDialog();
  assert.equal(await createLendingDialogs({ dialog: cancelled.dialog, window: () => win, validate }).chooseFolder(), null);
  const empty = fakeDialog({ picked: { canceled: false, filePaths: [] } });
  assert.equal(await createLendingDialogs({ dialog: empty.dialog, window: () => win, validate }).chooseFolder(), null);
  assert.equal(checked.length, 0);
  const picked = fakeDialog({ picked: { canceled: false, filePaths: ["/Users/me/Plans"] } });
  const folder = await createLendingDialogs({ dialog: picked.dialog, window: () => win, validate }).chooseFolder();
  assert.deepEqual(picked.calls, [["open", win, { title: "Choose a folder your bots may use on this computer", properties: ["openDirectory"] }]]);
  assert.equal(checked.length, 1);
  assert.equal(checked[0][0].path, "/Users/me/Plans");
  assert.equal(checked[0][0].write, false);
  assert.deepEqual({ path: folder.path, name: folder.name, write: folder.write }, { path: "/Users/me/Plans", name: "Plans", write: false });
});

test("the terminal is lent only after its warning's own yes, one question at a time; turning it off never asks", async () => {
  for (const [response, lent] of [[0, true], [1, false], [-1, false]]) {
    const { dialog, calls } = fakeDialog({ response });
    let lends = 0;
    await createLendingDialogs({ dialog, window: liveWindow, validate: named }).lendTerminal(true, async () => { lends += 1; });
    assert.equal(lends, lent ? 1 : 0, `response ${response}`);
    assert.equal(calls[0][1].defaultId, 1, "Cancel is the default");
  }
  let answer;
  const slow = { showMessageBox: () => new Promise(resolve => { answer = resolve; }) };
  const dialogs = createLendingDialogs({ dialog: slow, window: liveWindow, validate: named });
  let lends = 0;
  const first = dialogs.lendTerminal(true, async () => { lends += 1; });
  await dialogs.lendTerminal(true, async () => { lends += 1; });
  answer({ response: 0 });
  await first;
  assert.equal(lends, 1, "a second click while the question is open lends nothing more");
  const off = fakeDialog();
  let stopped = 0;
  await createLendingDialogs({ dialog: off.dialog, window: liveWindow, validate: named }).lendTerminal(false, async () => { stopped += 1; });
  assert.deepEqual([stopped, off.calls.length], [1, 0]);
});

test("the whole home folder is lent only after its own warning, and is named in the access dialog", async () => {
  const win = liveWindow(), isHome = async (path) => path === "/Users/me";
  for (const [response, lent] of [[0, true], [1, false], [-1, false]]) {
    const { dialog, calls } = fakeDialog({ response, picked: { canceled: false, filePaths: ["/Users/me"] } });
    const folder = await createLendingDialogs({ dialog, window: () => win, validate: named, isHome }).chooseFolder();
    assert.equal(calls[1][0], "message");
    assert.equal(calls[1][2].message, "Share your whole home folder?");
    // The truth, not a scare: secrets inside it stay private (proven through the lending path in shared-computer-access).
    assert.match(calls[1][2].detail, /readable by the bots you allow\. .*keys, passwords and browser data, like \.ssh .*always stay private\./);
    assert.deepEqual([calls[1][2].defaultId, calls[1][2].cancelId], [1, 1]);
    assert.equal(folder === null, !lent);
    if (lent) assert.deepEqual({ path: folder.path, home: folder.home, write: folder.write }, { path: "/Users/me", home: true, write: false });
  }
  const other = fakeDialog({ picked: { canceled: false, filePaths: ["/Volumes/Photos"] } });
  const drive = await createLendingDialogs({ dialog: other.dialog, window: () => win, validate: named, isHome }).chooseFolder();
  assert.equal(other.calls.length, 1);
  assert.equal(drive.home, undefined);
  const detail = serverAccessDetail({ name: "S", origin: "https://s.test" }, { folders: [{ path: "/Users/me", write: false, home: true }], terminal: false, computer: false });
  assert.equal(detail.split("\n\n")[1], "Read only: /Users/me (your whole home folder)");
});

test("a server's computer access is allowed only by the dialog's own Allow, and it says what each part lets the bots do", async () => {
  const env = { name: "Team server", origin: "https://team.example.test" };
  const grant = { folders: [{ path: "/Users/me/Plans", write: true }, { path: "/Users/me/Notes", write: false }], terminal: true, computer: false };
  for (const response of [0, 1, -1]) {
    const win = liveWindow(), { dialog, calls } = fakeDialog({ response });
    assert.equal(await createLendingDialogs({ dialog, window: () => win, validate: named }).confirmServerAccess(env, grant), response === 0);
    const [[kind, parent, options]] = calls;
    assert.equal(kind, "message");
    assert.equal(parent, win);
    assert.deepEqual({ ...options, detail: undefined }, { type: "warning", message: "Allow computer access for Team server?", detail: undefined, buttons: ["Allow access", "Cancel"], defaultId: 1, cancelId: 1 });
    assert.equal(options.detail, serverAccessDetail(env, grant));
  }
  const detail = serverAccessDetail(env, grant).split("\n\n");
  assert.equal(detail[0], "Server: https://team.example.test");
  assert.deepEqual(detail.slice(1, 3), ["Read and write: /Users/me/Plans", "Read only: /Users/me/Notes"]);
  assert.match(detail[3], /^Terminal: UNRESTRICTED commands as your user/);
  assert.equal(detail[4], "Computer control: off");
  const quiet = serverAccessDetail(env, { folders: [], terminal: "yes", computer: true }).split("\n\n");
  assert.equal(quiet[1], "Terminal: off");
  assert.match(quiet[2], /^Computer control: can view your screen/);
});

test("lending starts only after main's own yes, says what it lends and where to stop it, one question at a time", async () => {
  for (const [response, lent] of [[0, true], [1, false], [-1, false]]) {
    const { dialog, calls } = fakeDialog({ response });
    assert.equal(await createLendingDialogs({ dialog, window: liveWindow, validate: named, device: "Mac" }).confirmLending("Boat server"), lent);
    const [[, options]] = calls;
    assert.deepEqual([options.message, options.buttons, options.defaultId, options.cancelId], ["Let bots on Boat server use this Mac?", ["Let my bots use this Mac", "Cancel"], 1, 1]);
    assert.equal(options.detail, lendingDetail("Mac"));
  }
  assert.match(lendingDetail("Mac"), /screen and apps.*Folders and running commands stay off.*menu bar: pause or stop it/s);
  assert.match(lendingDetail("PC"), /taskbar/);
  let answer;
  const slow = { showMessageBox: () => new Promise(resolve => { answer = resolve; }) };
  const dialogs = createLendingDialogs({ dialog: slow, window: liveWindow, validate: named });
  const first = dialogs.confirmLending("Boat server");
  assert.equal(await dialogs.confirmLending("Boat server"), false, "a second click while the question is open lends nothing");
  answer({ response: 0 });
  assert.equal(await first, true);
});

test("the question is asked in the app's language, with the same buttons and Cancel as its default", async () => {
  const { dialog, calls } = fakeDialog({ response: 0 });
  const dialogs = createLendingDialogs({ dialog, window: liveWindow, validate: named, device: "Mac", locale: () => "es-ES" });
  assert.equal(await dialogs.confirmLending("Borja mini"), true);
  const [, options] = calls[0];
  assert.equal(options.message, "¿Dejar que los bots de Borja mini usen este Mac?");
  assert.deepEqual([options.buttons, options.defaultId, options.cancelId], [["Permitir", "Cancelar"], 1, 1]);
  assert.match(options.detail, /navegadores con tu sesión iniciada.*carpetas y los comandos siguen apagados.*barra de menús/s);
});

test("both languages ask every question, and any other language is asked in English", () => {
  const shape = (words) => [Object.keys(words), Object.keys(words.lend("Mac")), Object.keys(words.terminal("PC")), Object.keys(words.home)];
  assert.deepEqual(shape(lendingWords("es")), shape(lendingWords("en")));
  assert.equal(lendingWords("fr"), lendingWords("en"));
  assert.equal(lendingWords(undefined), lendingWords("en"));
});
