import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import type { ReactNode } from "react";
import "./globals.css";
import "./app-ui.css";
import "./scenes.css";
import "./stage.css";
import "./tiles.css";

const title = "Openpals: your own bots on the Claude and ChatGPT you already pay for";
const description = "Your own bots on the Claude and ChatGPT you already pay for. Free and open source.";
const preview = { url: "/preview.png", width: 1200, height: 630, alt: "Openpals. Your own bots on the Claude and ChatGPT you already pay for." };

export const metadata = {
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "Openpals", type: "website", images: [preview] },
  twitter: { card: "summary_large_image", title, description, images: [preview] },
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
