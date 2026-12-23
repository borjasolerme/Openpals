import type { ReactNode } from "react";
import { APPS, DOWNLOAD_URL, ENGINES, GITHUB_URL } from "../components/data";
import { DownloadButton, DownloadLink, PlatformNote } from "../components/Download";
import { Logo } from "../components/Logo";
import { PalRow } from "../components/PalRow";
import { RevealOnScroll } from "../components/RevealOnScroll";
import { AppsScene } from "../components/scenes/AppsScene";
import { BriefScene, CalendarScene, HandoffScene, ReplayScene } from "../components/scenes/FeatureScenes";
import { FilesScene } from "../components/scenes/FilesScene";
import { GiftScene } from "../components/scenes/GiftScene";
import { ModelScene } from "../components/scenes/ModelScene";
import { PhoneScene } from "../components/scenes/PhoneScene";
import { PlansScene } from "../components/scenes/PlansScene";
import { ApproveScene, MachinesScene, TerminalScene } from "../components/scenes/PrivateScenes";
import { Stage } from "../components/Stage";
import { Typewriter } from "../components/Typewriter";

const FAQ = [
  { q: "Is it free?", a: "Yes. Openpals is free and open source, with no plans to buy. Your bots run on the AI subscriptions you already pay for." },
  { q: "Can I mix subscriptions?", a: "Yes. Sign in to as many as you like and pick one for each bot. Add a backup, and the bot moves to it when the first one hits its limit." },
  { q: "Where does my data go?", a: "It stays on your computer, or on a server you own. We have no cloud and collect nothing. Your messages go only to the AI and the apps you connect." },
  { q: "What do I need?", a: "A Mac with Apple silicon or a Linux PC (beta), and one AI subscription, like Claude Code or Codex. You can add more later." },
  { q: "Can I use it on my phone?", a: "Yes. Move your bots to an always-on server, then open them in your phone's browser. They keep working while your computer is off." },
  { q: "Can bots use my computer?", a: "Yes, if you allow it. They click, browse and install things on the computer you pick, and you can pause or stop them at any time." },
];

/** A section opening: heading on the left, a two-tone line on the right. */
function SectionHead({ title, lead, rest }: { title: ReactNode; lead: string; rest?: string }) {
  return (
    <div className="section-head" data-reveal>
      <h2>{title}</h2>
      <p className="two-tone">
        <strong>{lead}</strong> {rest}
      </p>
    </div>
  );
}

function FeatureCard({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <article className="feature" data-reveal>
      <h3>{title}</h3>
      <p>{text}</p>
      <div className="feature-art">{children}</div>
    </article>
  );
}

function Marquee({ items, reverse = false }: { items: string[]; reverse?: boolean }) {
  const row = [...items, ...items, ...items, ...items];
  return (
    <div className={reverse ? "marquee reverse" : "marquee"} aria-hidden="true">
      <div className="marquee-track">
        {row.map((item, index) => (
          <span key={`${item}-${index}`}>
            <Logo name={item} size={reverse ? 20 : 26} />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <>
      <RevealOnScroll />

      <header className="nav">
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" width="28" height="28" />
          Openpals
        </a>
        <nav className="nav-links" aria-label="Main">
          <a href="#subscriptions">Subscriptions</a>
          <a href="#features">Features</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="nav-actions">
          <a className="button button-ghost button-small" href={GITHUB_URL}>
            GitHub
          </a>
          <DownloadLink />
        </div>
      </header>

      <main className="frame">
        <section className="hero">
          <h1>
            Your own bots on the Claude
            <br />
            and ChatGPT you already pay for.
          </h1>
          <p className="two-tone hero-note">100% open source.</p>
          <div className="actions">
            <DownloadButton />
            <a className="button button-ghost" href={GITHUB_URL}>
              View on GitHub
            </a>
            <PlatformNote />
          </div>
          <p className="two-tone hero-right">
            <strong>Use your Claude Code, Codex, Cursor or Gemini subscription.</strong> Or several at once, a different one per bot.
          </p>
        </section>

        <Stage />

        <section className="engines" data-reveal>
          <p>Runs on the subscriptions you already have</p>
          <Marquee items={ENGINES} />
          <Marquee items={APPS} reverse />
        </section>

        <section className="block" id="subscriptions">
          <SectionHead title="Bring your own subscriptions." lead="Sign in to as many as you like." rest="Each bot uses the one you pick, and moves to a backup when it hits its limit." />
          <div data-reveal>
            <PlansScene />
          </div>
        </section>

        <section className="block" id="features">
          <SectionHead title="Everything a teammate does." lead="Give each bot a job." rest="It remembers what you like and keeps going while you're away. Add another when the work grows." />
          <div className="features">
            <FeatureCard title="Takes initiative" text="Briefs you before you ask.">
              <BriefScene />
            </FeatureCard>

            <FeatureCard title="Uses a computer" text="Clicks, browses and installs for you.">
              <CalendarScene />
            </FeatureCard>

            <FeatureCard title="Learns a task once" text="Then repeats it without the AI.">
              <ReplayScene />
            </FeatureCard>

            <FeatureCard title="Works with the team" text="Bots hand work to each other.">
              <HandoffScene />
            </FeatureCard>
          </div>
        </section>

        <section className="ask" data-reveal>
          <h2>Just ask.</h2>
          <Typewriter />
        </section>

        <section className="private" id="private">
          <div className="private-inner">
            <SectionHead title="Yours alone." lead="100% open source." rest="Your bots and chats stay on machines you own. There is no cloud of ours." />
            <div className="private-cards">
              <article className="dark-card" data-reveal>
                <h3>Your computers</h3>
                <p>Bots work where you put them.</p>
                <MachinesScene />
              </article>
              <article className="dark-card" data-reveal>
                <h3>Open source</h3>
                <p>Read it, fork it, run it.</p>
                <TerminalScene />
              </article>
              <article className="dark-card" data-reveal>
                <h3>You approve</h3>
                <p>Big moves wait for your yes.</p>
                <ApproveScene />
              </article>
            </div>
          </div>
        </section>

        <section className="block">
          <SectionHead title="And there's more." lead="Files, phone, models." rest="Open your bots from anywhere, on any AI, with the apps you already use." />
          <div className="bento">
            <article className="tile tile-wide" data-reveal>
              <h3>Files in the chat</h3>
              <p>PDF, Word and Excel.</p>
              <FilesScene />
            </article>
            <article className="tile tile-wide" data-reveal>
              <h3>On your phone</h3>
              <p>Or any browser.</p>
              <PhoneScene />
            </article>
            <article className="tile" data-reveal>
              <h3>Any model</h3>
              <p>Each bot picks its own.</p>
              <ModelScene />
            </article>
            <article className="tile" data-reveal>
              <h3>Bring your bots</h3>
              <p>Move them over from Grok Bot.</p>
              <GiftScene />
            </article>
            <article className="tile" data-reveal>
              <h3>Your apps</h3>
              <p>Drag one to a bot.</p>
              <AppsScene />
            </article>
          </div>
        </section>

        <section className="faq" id="faq">
          <h2 data-reveal>Questions</h2>
          <div className="faq-list" data-reveal>
            {FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <div className="ending">
        <section className="closing">
          <h2 data-reveal>Meet your pals.</h2>
          <div className="actions" data-reveal>
            <DownloadButton light />
            <a className="button button-outline-light" href={GITHUB_URL}>
              View on GitHub
            </a>
          </div>
          <PalRow />
        </section>

        <footer className="footer">
          <div className="footer-brand">
            <a className="brand" href="/">
              <img src="/icon.svg" alt="" width="26" height="26" />
              Openpals
            </a>
            <p>Your own AI bots, open source.</p>
          </div>
          <nav aria-label="Product">
            <strong>Product</strong>
            <a href={DOWNLOAD_URL}>Download</a>
            <a href="#features">Features</a>
            <a href="#faq">FAQ</a>
          </nav>
          <nav aria-label="Open source">
            <strong>Open source</strong>
            <a href={GITHUB_URL}>GitHub</a>
            <a href={`${GITHUB_URL}/blob/main/CONTRIBUTING.md`}>Contributing</a>
            <a href={`${GITHUB_URL}/blob/main/LICENSE`}>Apache-2.0</a>
          </nav>
          <nav aria-label="Run it">
            <strong>Run it</strong>
            <a href={`${GITHUB_URL}/blob/main/docs/deploy-vps.md`}>Self-hosting</a>
            <a href={`${GITHUB_URL}/blob/main/docs/phone-web-app.md`}>Phone</a>
            <a href={`${GITHUB_URL}/releases`}>Releases</a>
          </nav>
        </footer>
      </div>
    </>
  );
}
