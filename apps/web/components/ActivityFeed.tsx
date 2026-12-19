"use client";

import { ACTIVITY } from "./data";
import { Mascot } from "./Mascot";
import { useTicker } from "./useTicker";

const SHOWN = 5;

/** A feed of what the bots just did, a new line every couple of seconds. */
export function ActivityFeed() {
  const [tick] = useTicker(1800);
  const items = Array.from({ length: SHOWN }, (_, index) => {
    const step = tick - index;
    return { step, item: ACTIVITY[((step % ACTIVITY.length) + ACTIVITY.length) % ACTIVITY.length] };
  });

  return (
    <ul className="feed" aria-live="off">
      {items.map(({ step, item }, index) => (
        <li className={index === 0 ? "feed-item fresh" : "feed-item"} key={step}>
          <Mascot name={item.bot} size={26} />
          <span>{item.text}</span>
          <time>{index === 0 ? "now" : `${index * 2}m`}</time>
        </li>
      ))}
    </ul>
  );
}
