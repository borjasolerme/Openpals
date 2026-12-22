const ROWS = 12;
const LABEL = 72;

const text = (value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
/** Electron reads "&" in a menu label as a mnemonic; "&&" is the character itself. */
const label = (value) => {
  const words = text(value);
  return (words.length > LABEL ? `${words.slice(0, LABEL - 1).trimEnd()}…` : words).replaceAll("&", "&&");
};
const id = (value) => typeof value === "string" && value.length > 0 && value.length <= 256;

/** The page's inbox as checked menu content; null when it is not one. */
export function inboxMenu(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.sections) || !text(value.open)) return null;
  let left = ROWS;
  const sections = value.sections.slice(0, 4).map((section) => {
    const rows = (Array.isArray(section?.rows) ? section.rows : [])
      .filter((row) => text(row?.label) && id(row.botId) && id(row.threadId)).slice(0, left)
      .map((row) => ({ label: label(row.label), target: { botId: row.botId, threadId: row.threadId, ...(id(row.messageId) ? { messageId: row.messageId } : {}) } }));
    left -= rows.length;
    return { title: label(section?.title), rows };
  }).filter((section) => section.rows.length);
  return { sections, tooltip: text(value.tooltip).slice(0, 120) || "Openpals", empty: label(value.empty), open: label(value.open) };
}

/** Linux tells an app neither where its tray icon is nor which click opens it, and Wayland places no window, so there the
 * inbox is the icon's own menu. */
export function createInboxTray({ Tray, Menu, nativeImage, iconPath, onOpenThread, onOpenApp, onQuit }) {
  const tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 22, height: 22 }));
  let shown = "";
  const show = (value, origin = null) => {
    const menu = inboxMenu(value);
    const next = JSON.stringify([menu, origin]);
    if (!menu || next === shown || tray.isDestroyed()) return;
    shown = next;
    tray.setToolTip(menu.tooltip);
    tray.setContextMenu(Menu.buildFromTemplate([
      ...menu.sections.length
        ? menu.sections.flatMap(({ title, rows }) => [
          { label: title, enabled: false },
          ...rows.map((row) => ({ label: row.label, click: () => onOpenThread(row.target, origin) })),
          { type: "separator" },
        ])
        : menu.empty ? [{ label: menu.empty, enabled: false }, { type: "separator" }] : [],
      { label: menu.open, click: () => onOpenApp() },
      { label: "Quit Openpals", click: () => onQuit() },
    ]));
  };
  tray.on("click", () => onOpenApp());
  show({ sections: [], open: "Open Openpals" });
  return {
    show,
    destroy() { if (!tray.isDestroyed()) tray.destroy(); },
  };
}

/** Null where another surface shows the inbox, or where the desktop refuses a tray icon. `isPage` tells the app's own page
 * from anything else that can send. */
export function startInboxTray({ platform = process.platform, ipcMain, isPage, log, ...options }) {
  if (platform !== "linux") return null;
  try {
    const tray = createInboxTray(options);
    ipcMain.on("inbox:tray", ({ sender }, value) => { if (isPage(sender)) tray.show(value, new URL(sender.getURL()).origin); });
    return tray;
  } catch (error) {
    log(`tray icon unavailable: ${error?.message ?? error}`);
    return null;
  }
}
