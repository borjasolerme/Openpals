import { Archive, BookOpen, Building2, ChartNoAxesColumn, Coins, Download, FlaskConical, Gauge, Info, KeyRound, LockKeyhole, Monitor, Palette, ScrollText, Settings, Sparkles, TabletSmartphone, Terminal, User, Users, Zap } from "lucide-react";
import { skillsLibraryEnabled } from "@/lib/feature-flags";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import type { AppSettingsSection, AppState } from "@/state/store-types";

// labelKey, not a label: t() reads the active pack when called, so a label resolved at module scope would freeze the
// boot language.

export type SettingsGroup = "you" | "ai" | "computers" | "account";

export const SETTINGS_GROUPS: Array<{ id: SettingsGroup; labelKey: LocaleKey }> = [
  { id: "you", labelKey: "settings.group.you" },
  { id: "ai", labelKey: "settings.group.ai" },
  { id: "computers", labelKey: "settings.group.computers" },
  { id: "account", labelKey: "settings.group.account" },
];

export const SECTIONS: Array<{
  id: AppSettingsSection;
  group: SettingsGroup;
  labelKey: LocaleKey;
  icon: typeof User;
  keywords: string[];
}> = [
  { id: "general", group: "you", labelKey: "settings.section.general", icon: User, keywords: ["profile", "pinned panels", "web panel", "dashboard", "pin a page", "name", "email", "about me", "suggestions", "suggested", "memory", "analytics", "effort", "new bots", "reasoning", "attachments", "clear attachments", "routines", "conversation", "schedule", "storage", "saved steps", "repeat", "computer tasks", "without ai", "forget", "tools", "tool calls", "run", "this run", "run card", "commands", "notifications", "sound", "sounds", "mute", "silent", "chime", "send", "enter", "return", "shift+enter", "ctrl+enter", "cmd+enter", "⌘+enter", "new line", "keyboard", "ime", "japanese"] },
  { id: "appearance", group: "you", labelKey: "settings.section.appearance", icon: Palette, keywords: ["skin", "theme", "appearance", "chat width", "width", "wide", "full width", "bubble", "bubbles", "threads", "show threads", "hide threads", "sidebar", "display", "pinned", "circles", "universal", "groups", "top", "message color", "my messages", "toolbar", "tools layout", "footer", "routines", "triggers", "team map", "color", "colour", "frame", "window frame", "title bar"] },
  { id: "companion", group: "you", labelKey: "settings.section.companion", icon: TabletSmartphone, keywords: ["companion", "device", "phone", "desktop", "client", "host", "pair", "pairing", "mobile", "https", "secure", "tailscale", "wifi", "remote", "advanced", "domain", "dns", "self-hosted", "server", "vps", "boat", "connect", "caddy", "where", "live"] },
  { id: "engines", group: "ai", labelKey: "settings.section.engines", icon: Terminal, keywords: ["models", "model providers", "engines", "claude", "codex", "grok", "providers", "cli", "sign in", "subscription"] },
  { id: "connections", group: "ai", labelKey: "settings.section.connections", icon: KeyRound, keywords: ["keys", "api", "api key", "api keys", "connections", "composio", "box", "xai", "mistral", "cerebras", "meta", "muse", "vps", "router", "openrouter", "base url", "openai", "anthropic", "groq", "greenference", "opencode", "deepseek", "provider", "lm studio", "lmstudio", "llm studio", "llmstudio", "bionic"] },
  { id: "decisionModel", group: "ai", labelKey: "settings.section.decisionModel", icon: Zap, keywords: ["decision", "extraction", "jev", "typesafe", "cloudflare", "workers ai", "clef", "clairic", "email", "routing", "auto", "rooms", "who answers"] },
  { id: "limits", group: "ai", labelKey: "settings.section.limits", icon: Gauge, keywords: ["limit", "limits", "timeout", "time limit", "group turns", "tool time", "mcp", "threads", "parallel", "concurrency", "automatic recovery", "backup model", "fallback"] },
  { id: "skills", group: "ai", labelKey: "settings.section.skills", icon: BookOpen, keywords: ["skills", "library", "assign", "agent skills", "skill md"] },
  { id: "computer", group: "computers", labelKey: "settings.section.computer", icon: Monitor, keywords: ["desktop", "browser", "built-in browser", "profiles", "browser profiles"] },
  { id: "logins", group: "computers", labelKey: "settings.section.logins", icon: LockKeyhole, keywords: ["logins", "login", "passwords", "password", "sign in", "2fa", "one-time code", "totp", "fill_login", "1password", "vault"] },
  { id: "usage", group: "account", labelKey: "settings.section.usage", icon: Coins, keywords: ["tokens", "cost", "billing", "plan", "quota", "remaining", "weekly", "5-hour", "model", "used"] },
  { id: "backups", group: "account", labelKey: "settings.section.backups", icon: Archive, keywords: ["export", "import", "restore", "full backup", "password", "recovery"] },
  { id: "import", group: "account", labelKey: "settings.section.import", icon: Download, keywords: ["import", "grok", "grok bot", "move", "cursor", "claude code", "codex", "gemini", "skills", "mcp", "tools", "bring"] },
  { id: "people", group: "account", labelKey: "settings.section.people", icon: Users, keywords: ["people", "users", "sign in", "members", "admins", "access"] },
  { id: "activity", group: "account", labelKey: "settings.section.activity", icon: ScrollText, keywords: ["activity", "audit", "log", "history", "who changed", "approvals", "decisions", "admin"] },
  { id: "workspaces", group: "account", labelKey: "settings.section.workspaces", icon: Building2, keywords: ["clients", "tenants", "fleet", "workspaces", "installation", "installations"] },
  { id: "experimental", group: "account", labelKey: "settings.section.experimental", icon: FlaskConical, keywords: ["early", "preview", "learn", "skill", "authoring"] },
  { id: "about", group: "account", labelKey: "settings.simple.page.about", icon: Info, keywords: ["about", "version", "welcome", "tour", "replay", "diagnostics", "logs", "support"] },
];

export type SimpleSettingsPage = {
  id: string;
  labelKey: LocaleKey;
  icon: typeof User;
  sections: AppSettingsSection[];
  keywords?: string[];
};

export const SIMPLE_PAGES: SimpleSettingsPage[] = [
  { id: "general", labelKey: "settings.section.general", icon: Settings, sections: ["general", "appearance", "people", "import"],
    keywords: ["account", "theme", "looks", "open at login", "startup", "advanced mode"] },
  { id: "ai", labelKey: "settings.group.ai", icon: Sparkles, sections: ["engines", "connections"] },
  { id: "computer", labelKey: "settings.simple.page.computer", icon: Monitor, sections: ["companion", "computer", "logins"] },
  { id: "billing", labelKey: "settings.simple.page.billing", icon: ChartNoAxesColumn, sections: ["usage"], keywords: ["billing", "plan", "quota", "weekly"] },
  { id: "about", labelKey: "settings.simple.page.about", icon: Info, sections: ["about"],
    keywords: ["about", "version", "welcome", "tour", "diagnostics", "logs", "support"] },
];

export const SIMPLE_HIDDEN_SECTIONS: readonly AppSettingsSection[] = ["backups", "experimental", "workspaces", "skills", "decisionModel", "limits", "activity"];

export function workspacesAvailable(config: AppState["config"] | undefined): boolean {
  return config?.fleet?.available === true;
}

/** The settings sections this person has here. */
export function availableSettingsSections(config: AppState["config"], ownerOrAdmin: boolean | null): typeof SECTIONS {
  return SECTIONS.filter(({ id }) => {
    if (id === "workspaces") return workspacesAvailable(config);
    if (id === "people") return !window.ogb;
    if (id === "activity") return !window.ogb && ownerOrAdmin === true;
    return id !== "skills" || skillsLibraryEnabled(config);
  });
}

export interface SettingsPlace { id: string; labelKey: LocaleKey; icon: typeof User; section: AppSettingsSection; keywords: string[] }

/** Each page Settings lists in this mode, and the section that opens it. */
export function settingsPlaces(config: AppState["config"], ownerOrAdmin: boolean | null, advanced: boolean): SettingsPlace[] {
  const sections = availableSettingsSections(config, ownerOrAdmin);
  if (advanced) return sections.map((entry) => ({ ...entry, section: entry.id }));
  return SIMPLE_PAGES.flatMap((page) => {
    const held = page.sections.flatMap((id) => sections.find((entry) => entry.id === id) ?? []);
    return held.length ? [{ ...page, section: held[0]!.id, keywords: [...(page.keywords ?? []), ...held.flatMap((entry) => [t(entry.labelKey), ...entry.keywords])] }] : [];
  });
}
