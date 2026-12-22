import type { MascotName } from "./Mascot";

export const GITHUB_URL = "https://github.com/borjasolerme/Openpals";
export const DOWNLOAD_URL = `${GITHUB_URL}/releases/latest`;
export const LATEST_RELEASE_API = "https://api.github.com/repos/borjasolerme/Openpals/releases/latest";

export type Bot = { id: MascotName; name: string; job: string; says: string };

/** The demo team from the app's own screenshots. */
export const BOTS: Bot[] = [
  { id: "planner", name: "Planner", job: "Sends your morning brief.", says: "Here's your morning brief." },
  { id: "researcher", name: "Researcher", job: "Finds and compares options.", says: "Three venues fit 30 people." },
  { id: "writer", name: "Writer", job: "Drafts in your tone.", says: "Here's a first draft." },
  { id: "developer", name: "Developer", job: "Runs your tests at night.", says: "Fixed. All tests pass." },
  { id: "inbox", name: "Inbox", job: "Tells you what needs you.", says: "Two things need you today." },
  { id: "travel", name: "Travel", job: "Checks you in for flights.", says: "You're checked in." },
  { id: "designer", name: "Designer", job: "Makes colour palettes.", says: "Three palettes are ready." },
];

export const PROMPTS: Array<{ bot: MascotName; name: string; text: string }> = [
  { bot: "researcher", name: "Researcher", text: "Find three venues near Lisbon for 30 people" },
  { bot: "writer", name: "Writer", text: "Draft this month's newsletter" },
  { bot: "travel", name: "Travel", text: "Check me in for tomorrow's flight" },
  { bot: "developer", name: "Developer", text: "Why did last night's tests fail?" },
  { bot: "inbox", name: "Inbox", text: "What needs me today?" },
];

export const ENGINES = ["Claude Code", "Codex", "Cursor", "OpenCode", "Gemini", "GitHub Copilot"];

export const APPS = ["Gmail", "Google Calendar", "Slack", "GitHub", "Notion", "Linear", "Any MCP server"];
