import "@fontsource-variable/geist";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Openpals: your AI team",
  description: "Chat with AI bots that work for you, on a computer you control.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
