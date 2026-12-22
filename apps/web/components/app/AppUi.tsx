import type { ReactNode } from "react";
import { Logo } from "../Logo";
import { Mascot, type MascotName } from "../Mascot";

/** The line above a message an automation sent: which one, and when. */
export function AppCaption({ name, time }: { name: string; time: string }) {
  return (
    <span className="app-caption">
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
        <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
      </svg>
      <strong>{name}</strong>· {time}
    </span>
  );
}

export function AppBubble({ mine = false, children }: { mine?: boolean; children: ReactNode }) {
  return <div className={mine ? "app-bubble mine" : "app-bubble"}>{children}</div>;
}

/** One automation in the app's list, switched on. */
export function AppAutomation({ name, bot, when }: { name: string; bot: string; when: string }) {
  return (
    <div className="app-surface app-automation">
      <div>
        <strong>{name}</strong>
        <span>
          {bot} · {when}
        </span>
      </div>
      <i className="app-switch" />
    </div>
  );
}

/** The card an automation's finished run leaves in the chat. */
export function AppRun({ name, time, children }: { name: string; time: string; children: ReactNode }) {
  return (
    <div className="app-surface app-run">
      <div>
        <i />
        <strong>{name}</strong>
        <span>Completed</span>
        <time>{time}</time>
      </div>
      <p>{children}</p>
    </div>
  );
}

const FILE_KINDS = { sheet: "#007a44", pdf: "#cd2834", document: "#3a6df0" } as const;

export type AppFileKind = keyof typeof FILE_KINDS;

export function AppFileThumb({ kind, height = 39 }: { kind: AppFileKind; height?: number }) {
  return (
    <svg viewBox="0 0 36 44" width={(height * 36) / 44} height={height} aria-hidden="true">
      <path d="M8 1h15l10 10v27a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V6a5 5 0 0 1 5-5z" fill="#f1f1f0" stroke="#cfcfcc" />
      <path d="M23 1v6a4 4 0 0 0 4 4h6" fill="none" stroke="#cfcfcc" />
      <path
        d={kind === "sheet" ? "M10 14.5h16a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H10A1.5 1.5 0 0 1 8.5 26V16a1.5 1.5 0 0 1 1.5-1.5zM8.5 21h19M18 14.5v13" : "M9 16h13M9 20.5h18M9 25h18M9 29.5h10"}
        fill="none"
        stroke="#a9a9a5"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path d="M3 35h30v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z" fill={FILE_KINDS[kind]} />
    </svg>
  );
}

export function AppFile({ kind, name, detail }: { kind: AppFileKind; name: string; detail: string }) {
  return (
    <div className="app-surface app-file">
      <AppFileThumb kind={kind} />
      <div>
        <strong>{name}</strong>
        <span>{detail}</span>
      </div>
    </div>
  );
}

/** A bot's question with its lettered answers; `picked` is the one being pressed. */
export function AppAsk({ bot, asker, title, choices, picked }: { bot: MascotName; asker: string; title: string; choices: string[]; picked?: number }) {
  return (
    <div className="app-surface app-ask">
      <span className="app-asker">
        <Mascot name={bot} size={18} />
        {asker}
      </span>
      <strong>{title}</strong>
      <ul>
        {choices.map((choice, index) => (
          <li className={index === picked ? "on" : undefined} key={choice}>
            <kbd>{"ABC"[index]}</kbd>
            {choice}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The chip at the top of a chat: its bots and its name. */
export function AppChatChip({ bots, name }: { bots: MascotName[]; name: string }) {
  return (
    <span className="app-surface app-chat-chip">
      <span className="faces">
        {bots.map((bot) => (
          <Mascot name={bot} size={22} key={bot} />
        ))}
      </span>
      {name}
    </span>
  );
}

const AI_STATES = { used: "In use", limit: "At its limit", ready: "Ready" } as const;

/** A bot's main AI and the backup that takes over at a usage limit. */
export function AppBackups({ bot, name, rows }: { bot: MascotName; name: string; rows: Array<{ ai: string; role: string; state: keyof typeof AI_STATES }> }) {
  return (
    <div className="app-surface app-backups">
      <span className="app-asker">
        <Mascot name={bot} size={18} />
        {name}
      </span>
      <ul>
        {rows.map((row) => (
          <li key={row.ai}>
            <Logo name={row.ai} size={18} />
            <div>
              <strong>{row.ai}</strong>
              <span>{row.role}</span>
            </div>
            <em className={row.state}>{AI_STATES[row.state]}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}
