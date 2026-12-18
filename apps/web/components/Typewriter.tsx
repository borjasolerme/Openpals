"use client";

import { PROMPTS } from "./data";
import { Mascot } from "./Mascot";
import { useTicker } from "./useTicker";

const TYPE = 40;
const HOLD = 30;
const CYCLE = 80;

/** A composer that types one request after another and shows which bot gets it. */
export function Typewriter() {
  const [tick] = useTicker(45);
  const round = Math.floor(tick / CYCLE);
  const step = tick % CYCLE;
  const prompt = PROMPTS[round % PROMPTS.length];
  const shown = Math.min(prompt.text.length, Math.round((step / TYPE) * prompt.text.length));
  const sent = step >= TYPE + HOLD - 10;

  return (
    <div className="typewriter" aria-label="Examples of what you can ask">
      <div className="typewriter-to" key={round}>
        <Mascot name={prompt.bot} size={30} />
        <span>
          To <strong>{prompt.name}</strong>
        </span>
      </div>
      <div className={sent ? "composer sent" : "composer"}>
        <span className="composer-text">
          {prompt.text.slice(0, shown)}
          <span className="caret" aria-hidden="true" />
        </span>
        <span className={shown === prompt.text.length ? "send ready" : "send"} aria-hidden="true">
          ↑
        </span>
      </div>
    </div>
  );
}
