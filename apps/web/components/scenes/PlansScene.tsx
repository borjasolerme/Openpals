"use client";

import type { CSSProperties } from "react";
import { AppBackups } from "../app/AppUi";
import { Logo } from "../Logo";
import type { MascotName } from "../Mascot";
import { Pal } from "../Pal";
import { part, useScene } from "../useScene";

const PLANS = [
  { name: "Claude Code", tint: "#d97757" },
  { name: "Codex", tint: "#111111" },
  { name: "Cursor", tint: "#6b6b6b" },
  { name: "Gemini", tint: "#3a6df0" },
];

const BEATS = [1500, 2700, 1300, 3000, 1300];
const CLIMBS = 1;
const LIMIT = 2;
const ON_BACKUP = 3;
const RESET = 4;

/** Each subscription is a bar its bots stand on. One reaches its limit, its bot hops to the backup, and returns after the reset. */
export function PlansScene() {
  const { ref, step } = useScene<HTMLDivElement>(BEATS, ON_BACKUP);
  const away = step === ON_BACKUP || step === RESET;
  const full = step >= CLIMBS && step <= ON_BACKUP;
  const atLimit = step === LIMIT || step === ON_BACKUP;
  const uses = [full ? 100 : 14, away ? 46 : 38, 26, 18];

  const riders: Array<{ bot: MascotName; plan: number; slot: number }> = [
    { bot: "developer", plan: away ? 1 : 0, slot: away ? -0.5 : 0 },
    { bot: "researcher", plan: 1, slot: away ? 0.5 : 0 },
    { bot: "designer", plan: 2, slot: 0 },
    { bot: "writer", plan: 3, slot: -0.5 },
    { bot: "planner", plan: 3, slot: 0.5 },
  ];
  const watching = away ? 1 : 0;

  return (
    <div className={part("plans", step === CLIMBS)} ref={ref} aria-hidden="true">
      <AppBackups
        bot="developer"
        name="Developer"
        rows={[
          { ai: "Claude Code", role: "Main AI", state: atLimit ? "limit" : away ? "ready" : "used" },
          { ai: "Codex", role: "Backup 1", state: away ? "used" : "ready" },
        ]}
      />
      <div className="plans-chart">
        <span className="plans-limit">Limit</span>
        {PLANS.map((plan, index) => (
          <div className={part("plan", index === 0 && atLimit)} style={{ "--use": uses[index], "--percent": uses[index], "--tint": plan.tint } as CSSProperties} key={plan.name}>
            <i />
            <strong>
              <Logo name={plan.name} size={18} />
              {plan.name}
            </strong>
            <em />
          </div>
        ))}
        {riders.map(({ bot, plan, slot }, index) => {
          const moving = bot === "developer";
          return (
            <span
              className={moving && !away ? "plans-pal home" : part("plans-pal", moving)}
              style={{ "--plan": plan, "--slot": slot, "--use": uses[plan] } as CSSProperties}
              key={bot}
            >
              <Pal
                name={bot}
                pose={{
                  lookX: moving ? (atLimit ? 0.9 : 0) : Math.sign(watching - plan) * 0.8,
                  lookY: moving ? (step === CLIMBS ? -0.8 : 0) : step === CLIMBS ? -0.6 : 0,
                  tilt: moving && step === LIMIT ? 8 : 0,
                  mood: moving && (step === 0 || step === ON_BACKUP) ? "happy" : "awake",
                }}
                blinkDelay={-index * 1.3}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}
