export const FREE = -1;

/** Where an app is: with bot 0, 1 or 2, or free. */
export type Home = typeof FREE | 0 | 1 | 2;
export type Placed = { app: string; home: Home };
export type Spot = { left: string; bottom: string };

export const START: Placed[] = [
  { app: "Gmail", home: 0 },
  { app: "GitHub", home: 1 },
  { app: "Google Calendar", home: 2 },
  { app: "Slack", home: FREE },
  { app: "Notion", home: FREE },
  { app: "Linear", home: FREE },
  { app: "Google Drive", home: FREE },
  { app: "Figma", home: FREE },
  { app: "Stripe", home: FREE },
  { app: "HubSpot", home: FREE },
  { app: "Jira", home: FREE },
  { app: "Sentry", home: FREE },
];

/** Each app's own hook while it is free, as steps from the middle of its row, so taking one never moves the others. */
const HOOKS: Record<string, { row: number; step: number }> = {
  Slack: { row: 0, step: -2.5 },
  Notion: { row: 0, step: -1.5 },
  Linear: { row: 0, step: -0.5 },
  "Google Drive": { row: 0, step: 0.5 },
  Figma: { row: 0, step: 1.5 },
  Stripe: { row: 0, step: 2.5 },
  HubSpot: { row: 1, step: -1 },
  Jira: { row: 1, step: 0 },
  Sentry: { row: 1, step: 1 },
  Gmail: { row: 1, step: -2 },
  GitHub: { row: 1, step: 2 },
  "Google Calendar": { row: 1, step: 3 },
};

const HOOK_GAP = "min(48px, 14%)";
const HEADS = 112;
const ICON_GAP = 40;
const STACK_ROWS = 3;
const STACK_COLUMNS = 3;

/** Moves an app to a new home, on top of what is already there. */
export function give(placed: Placed[], app: string, home: Home): Placed[] {
  if (placed.find((item) => item.app === app)?.home === home) return placed;
  return [...placed.filter((item) => item.app !== app), { app, home }];
}

/** The middle of a bot's head, or a point this many icons above it. */
export function above(home: Exclude<Home, typeof FREE>, level = 0): Spot {
  return { left: `${20 + home * 30}%`, bottom: `${HEADS + level * ICON_GAP}px` };
}

/** Where an app sits: on its hook while free, or on its bot's head, in as many columns as the stack needs. */
export function spotOf(placed: Placed[], app: string): Spot {
  const home = placed.find((item) => item.app === app)!.home;
  if (home === FREE) {
    const { row, step } = HOOKS[app];
    return { left: `calc(50% + ${step} * ${HOOK_GAP})`, bottom: `calc(100% - ${54 + row * 46}px)` };
  }
  const stack = placed.filter((item) => item.home === home).map((item) => item.app);
  const rows = Math.max(STACK_ROWS, Math.ceil(stack.length / STACK_COLUMNS));
  const columns = Math.ceil(stack.length / rows);
  const index = stack.indexOf(app);
  const { left, bottom } = above(home, index % rows);
  return { left: `calc(${left} + ${(Math.floor(index / rows) - (columns - 1) / 2) * ICON_GAP}px)`, bottom };
}

type Beat = { ms: number; placed: Placed[]; held: { app: string; home: Home; spot: Spot } | null; hand: Spot; pleased: Home };

const AWAY: Spot = { left: "104%", bottom: "70%" };
const MOVES: Array<[string, Exclude<Home, typeof FREE>]> = [["Slack", 0], ["Linear", 1], ["Notion", 2], ["Figma", 1]];

function script(): Beat[] {
  const beats: Beat[] = [{ ms: 900, placed: START, held: null, hand: AWAY, pleased: FREE }];
  let placed = START;
  for (const [app, home] of MOVES) {
    const over = above(home, placed.filter((item) => item.home === home).length + 0.6);
    beats.push({ ms: 750, placed, held: null, hand: spotOf(placed, app), pleased: FREE });
    beats.push({ ms: 850, placed, held: { app, home, spot: over }, hand: over, pleased: FREE });
    placed = give(placed, app, home);
    beats.push({ ms: 600, placed, held: null, hand: over, pleased: home });
  }
  beats.push({ ms: 2400, placed, held: null, hand: AWAY, pleased: MOVES.at(-1)![1] });
  return beats;
}

/** What the pointer shows, beat by beat, until a visitor moves an app. */
export const DEMO = script();
export const DEMO_REST = DEMO.length - 1;
