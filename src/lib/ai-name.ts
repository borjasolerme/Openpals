import { t } from "./i18n";

/** The name an AI account shows. The server names two accounts in English; any other name is a brand or the person's own. */
export function aiName(name: string): string {
  const normalized = name.trim().toLowerCase();
  if (normalized === "chatgpt plan") return t("planUsage.provider.chatgptPlan");
  if (normalized === "claude (api key)") return t("planUsage.provider.claudeApiKey");
  return name;
}
