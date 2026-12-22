"use client";

import type { CSSProperties } from "react";
import { Mascot, type MascotName } from "../Mascot";
import { part, useScene } from "../useScene";
import { Glyph } from "./Glyph";

const MACHINE_BEATS = [2400, 3400];

/** The Developer moves from this Mac to the idle one at home. */
export function MachinesScene() {
  const { ref, step } = useScene<HTMLUListElement>(MACHINE_BEATS);
  const moved = step === 1;
  return (
    <ul className="machines" ref={ref} aria-hidden="true">
      <li>
        <Glyph name="laptop" size={18} />
        This Mac
        <span className="faces">
          <Mascot name="planner" size={26} />
          <Mascot name="writer" size={26} />
        </span>
      </li>
      <li>
        <Glyph name="server" size={18} />
        Your server
        <span className="faces">
          <Mascot name="researcher" size={26} />
          <Mascot name="inbox" size={26} />
        </span>
      </li>
      <li className={part("machine-spare", moved)}>
        <Glyph name="mini" size={18} />
        Mac mini at home
        <em className={part("fade", !moved)}>Idle</em>
      </li>
      <li className={part("machine-mover", moved)}>
        <Mascot name="developer" size={26} />
      </li>
    </ul>
  );
}

const TERMINAL_BEATS = [500, 1500, 900, 1000, 3600];
const COMMANDS = ["gh repo clone borjasolerme/Openpals", "pnpm install", "pnpm dev"];

/** The three commands that run Openpals from source, typed one after another. */
export function TerminalScene() {
  const { ref, step } = useScene<HTMLDivElement>(TERMINAL_BEATS);
  return (
    <div className="terminal" ref={ref} aria-hidden="true">
      <div className="terminal-lines">
        {COMMANDS.map((command, index) => (
          <p className={part(step === index + 1 ? "command current" : "command", step > index)} key={command}>
            <span className={part("typed", step > index)} style={{ "--n": command.length } as CSSProperties}>
              {command}
            </span>
          </p>
        ))}
        <p className={part("terminal-url beat", step >= 4)}>http://127.0.0.1:5199</p>
      </div>
    </div>
  );
}

const APPROVE_BEATS = [1300, 280, 1100, 280, 1100, 280, 3000];
const REQUESTS: Array<{ bot: MascotName; text: string }> = [
  { bot: "planner", text: "Add a bot" },
  { bot: "researcher", text: "Start a group chat" },
  { bot: "developer", text: "Set up a team" },
];

/** Three requests, approved one by one. */
export function ApproveScene() {
  const { ref, step } = useScene<HTMLUListElement>(APPROVE_BEATS);
  return (
    <ul className="requests" ref={ref} aria-hidden="true">
      {REQUESTS.map((request, index) => {
        const pressed = step === index * 2 + 1;
        const approved = step >= index * 2 + 2;
        return (
          <li key={request.text}>
            <Mascot name={request.bot} size={26} />
            {request.text}
            <span className="scene-stack">
              <b className={part("fade", !approved)}>
                <span className={part("press", pressed)}>Approve</span>
              </b>
              <span className={part("fade", approved)}>
                <span className={part("tick", approved)}>
                  <Glyph name="check" size={12} />
                </span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
