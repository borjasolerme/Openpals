// The menu bar window's page sees only window.openpalsToday, never Node or ipcRenderer.
const { contextBridge, ipcRenderer } = require("electron");

const id = (value) => typeof value === "string" && value.length > 0 && value.length <= 256;

contextBridge.exposeInMainWorld("openpalsToday", {
  setCount(count) {
    if (Number.isInteger(count) && count >= 0 && count < 100) ipcRenderer.send("today:count", count);
  },
  openThread(botId, threadId, messageId) {
    if (id(botId) && id(threadId)) ipcRenderer.send("today:open-thread", { botId, threadId, ...(id(messageId) ? { messageId } : {}) });
  },
  openApp() {
    ipcRenderer.send("today:open-app");
  },
  openIdeas() {
    ipcRenderer.send("today:open-ideas");
  },
  resize(height) {
    if (Number.isFinite(height) && height > 0) ipcRenderer.send("today:resize", Math.round(height));
  },
});
