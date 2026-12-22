import { Brain, FileText, Folder, Zap } from "lucide-react";
import { useMemo } from "react";

import { t } from "@/lib/i18n";
import { shortPath } from "@/lib/short-path";
import { SIDEBAR_INLINE, useMediaQuery } from "@/lib/use-media-query";
import { useStore } from "@/state/store";
import type { Bot } from "@/state/store-types";
import { recentChangedFiles, sharedFileReferences } from "../ComputerFilesPane";
import { useDesktopCapabilities } from "../DesktopCapabilities";
import { LibraryList } from "../LibraryList";
import { useManagedSkills } from "../bot-settings/SkillsSection";
import type { SimplePageId } from "./page-registry";
import { Card, CardLabel, NavRow, RowIcon, rowCls } from "./rows";
import { memoryNotes } from "./memory-notes";
import { useMemoryDoc } from "./use-memory-doc";

const fileName = (path: string) => path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

export function LibraryTab({ bot, onOpen }: { bot: Bot; onOpen: (page: SimplePageId) => void }) {
  const { dispatch } = useStore();
  const { capabilities } = useDesktopCapabilities();
  const phone = !useMediaQuery(SIDEBAR_INLINE, true);
  const skills = useManagedSkills(bot);
  const memory = useMemoryDoc(bot);
  const unshared = useMemo(() => {
    const shared = sharedFileReferences(bot);
    return recentChangedFiles(bot).filter((path) => !shared.has(path));
  }, [bot]);
  const skillsOn = skills.skills.filter((skill) => skill.enabled).length;
  const notes = memory.doc ? memoryNotes(memory.doc.text).length : null;
  const memoryValue = bot.memoryEnabled === false ? t("botPanel.memory.off")
    : notes === null ? (memory.error ? t("botPanel.memory.nothingYet") : undefined)
    : notes === 0 ? t("botPanel.memory.nothingYet")
    : notes === 1 ? t("botPanel.memory.note") : t("botPanel.memory.notes", { count: notes });
  const keeps = (
    <Card anchor="keeps">
      <NavRow data-panel-page="memory" icon={Brain} title={t("botPanel.memoryRow")} value={memoryValue} onClick={() => onOpen("memory")} />
      <NavRow
        data-panel-page="skills"
        icon={Zap}
        title={t("botSettings.simple.skills")}
        value={skills.loading ? undefined : skillsOn > 0 ? skillsOn : t("botPanel.none")}
        onClick={() => onOpen("skills")}
      />
      <NavRow
        data-panel-page="folder"
        icon={Folder}
        title={t("computer.files.folder")}
        value={bot.cwd ? shortPath(bot.cwd, capabilities.host?.homeDir) : t("botPanel.folder.private")}
        onClick={() => onOpen("folder")}
      />
    </Card>
  );

  return (
    <div data-panel-tabpanel="library" className="pt-2">
      <LibraryList
        key={bot.id}
        owner={{ kind: "bots", id: bot.id }}
        version={`${bot.messages.at(-1)?.id ?? ""}:${Boolean(bot.busy)}`}
        empty={t("botPanel.library.empty")}
        onShown={() => { if (phone) dispatch({ type: "toggleSettings", open: false }); }}
      />
      {unshared.length > 0 && (
        <section data-panel-card="files">
          <CardLabel>{t("computer.files.notShared")}</CardLabel>
          <ul>
            {unshared.map((path) => (
              <li key={path} title={t("computer.files.notSharedHint")} className={rowCls}>
                <RowIcon icon={FileText} />
                <span className="min-w-0 flex-1 truncate text-base text-ink-secondary">{fileName(path)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {keeps}
    </div>
  );
}
