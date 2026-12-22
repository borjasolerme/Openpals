import type { MascotName } from "./Mascot";

export const GITHUB_URL = "https://github.com/borjasolerme/Openpals";
export const DOWNLOAD_URL = `${GITHUB_URL}/releases/latest`;
export const LATEST_RELEASE_API = "https://api.github.com/repos/borjasolerme/Openpals/releases/latest";

export const PROMPTS: Array<{ bot: MascotName; name: string; text: string }> = [
  { bot: "researcher", name: "Researcher", text: "Find three venues near Lisbon for 30 people" },
  { bot: "writer", name: "Writer", text: "Draft this month's newsletter" },
  { bot: "travel", name: "Travel", text: "Check me in for tomorrow's flight" },
  { bot: "developer", name: "Developer", text: "Why did last night's tests fail?" },
  { bot: "inbox", name: "Inbox", text: "What needs me today?" },
];

export const ENGINES = ["Claude Code", "Codex", "Cursor", "OpenCode", "Gemini", "GitHub Copilot"];

export const APPS = ["Gmail", "Google Calendar", "Slack", "GitHub", "Notion", "Linear", "Any MCP server"];
