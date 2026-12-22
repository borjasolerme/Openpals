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
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
