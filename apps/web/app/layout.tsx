import "@fontsource-variable/geist";
import type { ReactNode } from "react";
import "./globals.css";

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
