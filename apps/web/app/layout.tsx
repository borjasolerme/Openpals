import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import type { ReactNode } from "react";
import "./globals.css";
import "./app-ui.css";
import "./scenes.css";
import "./stage.css";
import "./tiles.css";

export const metadata = {
  title: "Openpals: your own AI bots, open source",
  description: "AI bots on your Claude Code, Codex, Cursor or Gemini subscription.",
  icons: { icon: "/icon.svg" },
  metadataBase: new URL("https://openpals.si"),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="canonical" href="https://openpals.si/" />
      </head>
      <body>
        {children}
        <script async src="https://scripts.simpleanalyticscdn.com/latest.js"></script>
        <noscript>
          <img
            src="https://queue.simpleanalyticscdn.com/noscript.gif"
            alt=""
            referrerPolicy="no-referrer-when-downgrade"
          />
        </noscript>
      </body>
    </html>
  );
}
