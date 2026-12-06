import { useState } from "react";
import { Copy, Download, Eye, Share2, Trash2 } from "lucide-react";

import { copyText } from "@/lib/copy-text";
import { shareLearnedSkillsMode } from "@/lib/feature-flags";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import type { Bot } from "@/state/store-types";
import type { SkillShareRecord } from "../../../shared/skill-request";
import type { SidebarMenuItem } from "../SidebarPopoverMenu";
import { useBotEditor } from "./BotEditorContext";
import type { ManagedSkill } from "./SkillsSection";

const LEARN_SOURCE = "learn:";

const skillPath = (bot: Bot, skill: ManagedSkill) => skill.origin === "library"
  ? `/api/skills-library/${encodeURIComponent(skill.name)}`
  : `/api/bots/${bot.id}/skills/${encodeURIComponent(skill.name)}`;

export async function readSkillText(
  request: ReturnType<typeof useBotEditor>["request"],
  bot: Bot,
  skill: ManagedSkill,
): Promise<{ text?: string; changedSha256?: string }> {
  return await request(skillPath(bot, skill)) as { text?: string; changedSha256?: string };
}

/** A learned skill of the bot's own, switched on: the only kind the team library takes. */
const shareableSkill = (skill: ManagedSkill) =>
  (skill.origin === undefined || skill.origin === "private") && skill.enabled && skill.source.startsWith(LEARN_SOURCE);

const removableSkill = (skill: ManagedSkill) => skill.origin !== "imported" && skill.origin !== "native";

function downloadName(disposition: string | null, fallback: string): string {
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? fallback;
}

async function downloadSkill(bot: Bot, skill: ManagedSkill): Promise<void> {
  const response = await fetch(`/api/bots/${bot.id}/skills/${encodeURIComponent(skill.name)}/download`);
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || t("skills.actions.downloadFailed"));
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName(response.headers.get("content-disposition"), `${skill.name}.zip`);
  link.style.display = "none";
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Chromium may read the blob after the click task ends.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export function useSkillActions(bot: Bot, { onError, onShared }: { onError: (message: string) => void; onShared: () => Promise<void> }) {
  const { request } = useBotEditor();
  const { state } = useStore();
  const [note, setNote] = useState("");
  const canShare = shareLearnedSkillsMode(state.config) !== "off";

  const run = async (work: () => Promise<string | void>) => {
    setNote("");
    onError("");
    try {
      setNote((await work()) ?? "");
    } catch (cause) {
      onError(cause instanceof Error && cause.message ? cause.message : t("skills.actions.failed"));
    }
  };

  const copy = (skill: ManagedSkill) => run(async () => {
    const { text } = await readSkillText(request, bot, skill);
    if (!text || (await copyText(text)) !== "copied") throw new Error(t("skills.actions.copyFailed"));
    return t("skills.actions.copied", { name: skill.name });
  });
  const share = (skill: ManagedSkill) => run(async () => {
    const { shared } = await request<{ shared: SkillShareRecord }>(`/api/bots/${bot.id}/skills/${encodeURIComponent(skill.name)}/share`, { method: "POST" });
    await onShared();
    const names = shared.assigned.filter((mate) => mate.botId !== bot.id).map((mate) => mate.name);
    return names.length ? t("skills.actions.shared", { name: skill.name, names: names.join(", ") }) : t("skills.actions.sharedNobody", { name: skill.name });
  });

  const items = (skill: ManagedSkill, actions: { view: () => void; remove: () => void; disabled: boolean }): SidebarMenuItem[] => [
    { key: "view", label: t("skills.actions.view"), icon: <Eye size={15} />, onSelect: actions.view },
    { key: "download", label: t("skills.actions.download"), icon: <Download size={15} />, onSelect: () => void run(() => downloadSkill(bot, skill)) },
    { key: "copy", label: t("skills.actions.copy"), icon: <Copy size={15} />, onSelect: () => void copy(skill) },
    ...(canShare && shareableSkill(skill)
      ? [{ key: "share", label: t("approval.applied.shareSkill"), icon: <Share2 size={15} />, disabled: actions.disabled, onSelect: () => void share(skill) }]
      : []),
    ...(removableSkill(skill)
      ? [{ key: "remove", label: t(skill.origin === "library" ? "skills.actions.unassign" : "skills.actions.remove"), icon: <Trash2 size={15} />,
        separatorBefore: true, disabled: actions.disabled, onSelect: actions.remove }]
      : []),
  ];

  return { items, note };
}
