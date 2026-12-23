import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import type { ReactNode } from "react";
import { PREVIEW, SITE_URL } from "../components/site";
import "./globals.css";
import "./app-ui.css";
import "./scenes.css";
import "./stage.css";
import "./tiles.css";
import "./blog.css";

const title = "Openpals: your own bots on the Claude and ChatGPT you already pay for";
const description = "Your own bots on the Claude and ChatGPT you already pay for. Free and open source.";

export const metadata = {
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "Openpals", type: "website", images: [PREVIEW] },
  twitter: { card: "summary_large_image", title, description, images: [PREVIEW] },
  icons: { icon: "/icon.svg" },
  metadataBase: new URL(SITE_URL),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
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
