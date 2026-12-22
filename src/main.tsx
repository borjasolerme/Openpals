import "./lib/adopt-former-storage";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { readSessionState, SERVICE_TRUST_REASON, takePairingCodeFromLocation } from "./lib/session";
import { bootstrapBrand, productName } from "./lib/brand";
import { loadPageLanguage } from "./lib/language-preference";
import { applySkinChoice, readSkinChoice } from "./lib/skins";
import { applyChatWidth, readChatWidth } from "./lib/chat-width";
import { applySoftwareRendering } from "./lib/software-rendering";
import { watchThemeColor } from "./lib/theme-color";
import { settleAdvancedModeDefault } from "./lib/interface-mode";
import { LendLinkNotice, PairPage } from "./pair/PairPage";
import { PageBoundary, reloadOnceForChunk } from "./components/PageBoundary";
import { endedBeforeReload, forgetEndedSession, SESSION_ENDED_REASON } from "./lib/session-ended";
import "./styles.css";

// Before first paint; settleAdvancedModeDefault must run before applySkin writes openpals-skin.
settleAdvancedModeDefault();
applySkinChoice(readSkinChoice());
applySoftwareRendering();
applyChatWidth(readChatWidth());
watchThemeColor();

// The app is its own chunk, so these pages don't parse it. Everywhere else its fetch starts now, alongside the session
// read, instead of after it. A failed fetch renders as a throw, so PageBoundary offers a reload.
const PAGES_WITHOUT_THE_APP = new Set(["/pair", "/desktop-viewer", "/today"]);
const loadApp = () => import("./App").catch((error: unknown) => ({ default: (): never => { throw error; } }));
const appPage = PAGES_WITHOUT_THE_APP.has(location.pathname) ? null : loadApp();

async function chooseRoot(): Promise<React.ReactNode> {
  // A link from "Add a computer" is for Openpals on the computer being lent, never a browser sign-in.
  if (location.pathname === "/pair" && new URLSearchParams(location.hash.slice(1)).get("lend") === "1") return <LendLinkNotice />;
  if (location.pathname === "/pair") return <PairPage initialCode={takePairingCodeFromLocation()} />;
  const session = await readSessionState();
  if (session.kind === "unauthenticated") {
    return <PairPage initialCode={null} reason={endedBeforeReload() ? SESSION_ENDED_REASON : session.error} />;
  }
  forgetEndedSession();
  if (session.kind === "loopback" && session.trust === "service") return <PairPage initialCode={null} reason={SERVICE_TRUST_REASON} />;
  if (location.pathname === "/today") {
    const { InboxPage } = await import("./components/InboxPage");
    return <InboxPage />;
  }
  if (location.pathname === "/desktop-viewer") {
    const { DesktopViewer } = await import("./components/DesktopViewer");
    return <DesktopViewer />;
  }
  const { default: App } = await (appPage ?? loadApp());
  return <App />;
}

// The window is named before the brand file is asked for: the answer only ever renames it.
document.title = productName();
void Promise.all([bootstrapBrand(), chooseRoot(), loadPageLanguage()]).then(([, root]) => {
  // A preloaded piece that failed to download (an update renamed it, a proxy dropped it): reload once by itself.
  window.addEventListener("vite:preloadError", (event) => {
    const error = (event as Event & { payload?: unknown }).payload;
    if (error instanceof Error && reloadOnceForChunk(error)) event.preventDefault();
  });
  createRoot(document.getElementById("root")!).render(<StrictMode><PageBoundary>{root}</PageBoundary></StrictMode>);
});
