import type { ReactNode } from "react";
import { RevealOnScroll } from "../../components/RevealOnScroll";
import { SiteEnding, SiteHeader } from "../../components/SiteChrome";

export default function CompareLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <RevealOnScroll />
      <SiteHeader home="/" />
      <main className="frame">{children}</main>
      <SiteEnding home="/" />
    </>
  );
}
