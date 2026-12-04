/**
 * The microphone's IPC for this app's pages: dictation and calls. `speech`: speech.mjs's start/stop/finish.
 * `appleSpeech`: this platform has the on-device recognizer.
 */
export function registerSpeechIpc({ ipcMain, localOnly, BrowserWindow, appleSpeech, speech }) {
  ipcMain.handle("speech:start", localOnly("speech:start", (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (!appleSpeech) {
      win.webContents.send("speech:end", { code: 2, reason: "unsupported-platform" });
      return;
    }
    speech.start(win, options);
  }));
  ipcMain.handle("speech:stop", localOnly("speech:stop", (event) => {
    if (appleSpeech) speech.stop(BrowserWindow.fromWebContents(event.sender));
  }));
  ipcMain.handle("speech:finish", localOnly("speech:finish", (event) => {
    if (appleSpeech) speech.finish(BrowserWindow.fromWebContents(event.sender));
  }));
}
