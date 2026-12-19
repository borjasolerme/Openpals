import type { MascotName } from "./Mascot";

export const GITHUB_URL = "https://github.com/borjasolerme/Openpals";
export const DOWNLOAD_URL = `${GITHUB_URL}/releases/latest`;

export type Bot = { id: MascotName; name: string; color: string; job: string; says: string };

/** The demo team from the app's own screenshots, with the colours of the app's palette. */
export const BOTS: Bot[] = [
  { id: "planner", name: "Planner", color: "#377FE6", job: "Sends your morning brief.", says: "Here's your morning brief." },
  { id: "researcher", name: "Researcher", color: "#8057C8", job: "Finds and compares options.", says: "Three venues fit 30 people." },
  { id: "writer", name: "Writer", color: "#E5634E", job: "Drafts in your tone.", says: "Here's a first draft." },
  { id: "developer", name: "Developer", color: "#E78531", job: "Runs your tests at night.", says: "Fixed. All tests pass." },
  { id: "inbox", name: "Inbox", color: "#009957", job: "Tells you what needs you.", says: "Two things need you today." },
  { id: "travel", name: "Travel", color: "#0EA5C6", job: "Checks you in for flights.", says: "You're checked in." },
  { id: "designer", name: "Designer", color: "#D84F8B", job: "Makes colour palettes.", says: "Three palettes are ready." },
];

export const ACTIVITY: Array<{ bot: MascotName; text: string }> = [
  { bot: "planner", text: "Planner sent your morning brief" },
  { bot: "inbox", text: "Inbox filed 31 newsletters" },
  { bot: "developer", text: "Developer ran the nightly tests" },
  { bot: "researcher", text: "Researcher shortlisted three venues" },
  { bot: "travel", text: "Travel checked you in" },
  { bot: "designer", text: "Designer shared three palettes" },
  { bot: "writer", text: "Writer drafted the newsletter" },
  { bot: "planner", text: "Planner held 16:00 for focus" },
];

export const PROMPTS: Array<{ bot: MascotName; name: string; text: string }> = [
  { bot: "researcher", name: "Researcher", text: "Find three venues near Lisbon for 30 people" },
  { bot: "writer", name: "Writer", text: "Draft this month's newsletter" },
  { bot: "travel", name: "Travel", text: "Check me in for tomorrow's flight" },
  { bot: "developer", name: "Developer", text: "Why did last night's tests fail?" },
  { bot: "inbox", name: "Inbox", text: "What needs me today?" },
];

export const AUTOMATIONS: Array<{ bot: MascotName; title: string; when: string }> = [
  { bot: "planner", title: "Morning brief", when: "Every weekday at 8:00" },
  { bot: "inbox", title: "Tidy the inbox", when: "Every weekday at 17:30" },
  { bot: "developer", title: "Nightly test run", when: "Every day at 2:00" },
  { bot: "developer", title: "Review new pull requests", when: "When GitHub opens one" },
];

export const ENGINES = ["Claude Code", "Codex", "Cursor", "OpenCode", "Gemini", "GitHub Copilot"];

export const APPS = ["Gmail", "Google Calendar", "Slack", "GitHub", "Notion", "Linear", "Any MCP server"];
