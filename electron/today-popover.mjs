export const TODAY_WIDTH = 376;
const MIN_HEIGHT = 80;
const MAX_HEIGHT = 640;
const GAP = 4;

export function popoverBounds(trayBounds, workArea, height) {
  const h = Math.min(Math.max(Math.round(height), MIN_HEIGHT), Math.min(MAX_HEIGHT, workArea.height));
  const centred = Math.round(trayBounds.x + trayBounds.width / 2 - TODAY_WIDTH / 2);
  const x = Math.min(Math.max(centred, workArea.x), workArea.x + workArea.width - TODAY_WIDTH);
  const below = trayBounds.y + trayBounds.height + GAP;
  const y = below + h <= workArea.y + workArea.height ? below : Math.max(workArea.y, trayBounds.y - GAP - h);
  return { x, y, width: TODAY_WIDTH, height: h };
}

export const trayTitle = (count) => (count > 0 ? String(count) : "");

export function createTodayPopover({ Tray, Menu, nativeImage, BrowserWindow, screen, ipcMain, menuBarIconPath, preload, url, onOpenThread, onOpenApp, onOpenIdeas, onQuit }) {
  const icon = nativeImage.createFromPath(menuBarIconPath);
  icon.setTemplateImage(true);
  const tray = new Tray(icon);
  tray.setToolTip("Openpals");
  let height = 320;
  let loaded = null;
  const win = new BrowserWindow({
    width: TODAY_WIDTH, height, show: false, frame: false, resizable: false, movable: false, minimizable: false,
    maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: true, roundedCorners: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload },
  });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  const load = () => {
    const target = url();
    if (!target || target === loaded) return;
    loaded = target;
    void win.loadURL(target).catch(() => { loaded = null; });
  };
  const place = () => {
    const bounds = tray.getBounds();
    const display = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y });
    win.setBounds(popoverBounds(bounds, display.workArea, height));
  };
  const hide = () => { if (!win.isDestroyed()) win.hide(); };
  const toggle = () => {
    if (win.isVisible()) return hide();
    load();
    place();
    win.show();
    win.focus();
  };
  win.on("blur", hide);
  tray.on("click", toggle);
  tray.on("right-click", () => tray.popUpContextMenu(Menu.buildFromTemplate([
    { label: "Open Openpals", click: () => onOpenApp() },
    { type: "separator" },
    { label: "Quit Openpals", click: () => onQuit() },
  ])));

  const fromPopover = (handler) => (event, value) => {
    if (win.isDestroyed() || event.sender !== win.webContents) return;
    handler(value, new URL(event.sender.getURL()).origin);
  };
  const channels = {
    "today:count": fromPopover((count) => { if (!tray.isDestroyed()) tray.setTitle(trayTitle(count)); }),
    "today:resize": fromPopover((next) => { height = next; if (win.isVisible()) place(); }),
    "today:open-thread": fromPopover((target, origin) => { hide(); onOpenThread(target, origin); }),
    "today:open-app": fromPopover(() => { hide(); onOpenApp(); }),
    "today:open-ideas": fromPopover(() => { hide(); onOpenIdeas(); }),
  };
  for (const [channel, handler] of Object.entries(channels)) ipcMain.on(channel, handler);
  load();

  return {
    owns: (candidate) => candidate === win,
    reload() { loaded = null; load(); },
    destroy() {
      for (const [channel, handler] of Object.entries(channels)) ipcMain.removeListener(channel, handler);
      if (!win.isDestroyed()) win.destroy();
      if (!tray.isDestroyed()) tray.destroy();
    },
  };
}
