import { useState } from "react";
import { Folder, FolderOpen } from "lucide-react";
import { api, type Group } from "@/state/store";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { shortPath } from "@/lib/short-path";
import { useDesktopCapabilities } from "./DesktopCapabilities";
import { Button } from "./ui/Button";
import { IconButton } from "./ui/IconButton";

/**
 * PATCHed directly, not via patchGroup: the server validates the path, and a rejected folder must not stick in local
 * state.
 */
export function RoomWorkingFolder({ group, heading = true }: { group: Group; heading?: boolean }) {
  const { capabilities } = useDesktopCapabilities();
  const home = capabilities.host.homeDir;
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const canPick = Boolean(window.ogb?.pickFolder);
  const pinned = group.pinnedCwd;
  const locked = pinned !== undefined;
  const shownCwd = locked ? (pinned ?? undefined) : group.cwd;

  const save = async (cwd: string | null) => {
    setSaving(true);
    setError(null);
    try {
      await api(`/api/groups/${group.id}`, { method: "PATCH", body: JSON.stringify({ cwd }) });
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const pick = async () => {
    const chosen = await window.ogb?.pickFolder?.(group.cwd);
    if (chosen) void save(chosen);
  };

  return (
    <div data-room-working-folder className="rounded-xl bg-card p-4">
      {heading && <>
        <div className="text-lg font-medium text-ink">{t("room.folder.title")}</div>
        <div className="mt-0.5 text-base text-ink-secondary">{t("room.folder.detail")}</div>
      </>}
      {locked ? (
        <div className={cn(heading && "mt-3")}>
          <div className="truncate rounded-lg border border-hairline/40 bg-inset px-3 py-2 font-mono text-base text-ink" title={shownCwd}>
            {shownCwd ? shortPath(shownCwd, home) : <span className="text-ink-secondary">{t("room.folder.own")}</span>}
          </div>
          <div className="mt-2 text-sm text-ink-secondary">
            {t("room.folder.locked")}
          </div>
        </div>
      ) : canPick ? (
        <div className={cn("flex items-center gap-2", heading && "mt-3")}>
          <div className="min-w-0 flex-1 truncate rounded-lg border border-hairline/40 bg-inset px-3 py-2 font-mono text-base text-ink" title={group.cwd}>
            {group.cwd ? shortPath(group.cwd, home) : <span className="text-ink-secondary">{t("room.folder.own")}</span>}
          </div>
          <Button size="lg" onClick={() => void pick()} disabled={saving} className="shrink-0">
            <FolderOpen size={14} /> {t("room.folder.choose")}
          </Button>
          {group.cwd && (
            <Button variant="ghost" size="lg" onClick={() => void save(null)} disabled={saving} className="shrink-0">
              {t("keys.clear")}
            </Button>
          )}
        </div>
      ) : (
        <form
          className={cn("flex items-center gap-2", heading && "mt-3")}
          onSubmit={(e) => {
            e.preventDefault();
            void save((draft ?? group.cwd ?? "").trim() || null);
          }}
        >
          <input
            className="w-full rounded-lg border border-hairline/40 bg-inset px-3 py-2.5 font-mono text-base text-ink placeholder:text-ink-secondary focus:outline-none"
            aria-label={t("room.folder.title")}
            placeholder={t("room.folder.placeholder")}
            value={draft ?? group.cwd ?? ""}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit" size="lg" disabled={saving || draft === null} className="shrink-0">
            {t("common.save")}
          </Button>
        </form>
      )}
      {error && <div className="mt-2 text-sm text-danger">{error}</div>}
    </div>
  );
}

export function roomWorkingFolder(group: Group): { path: string; name: string } | null {
  const path = group.pinnedCwd === undefined ? group.cwd : (group.pinnedCwd ?? undefined);
  if (!path) return null;
  return { path, name: path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path };
}

export function RoomWorkingFolderChip({ group, onToggle }: { group: Group; onToggle: () => void }) {
  const folder = roomWorkingFolder(group);
  if (!folder) {
    return (
      <IconButton onClick={onToggle} label={t("room.folder.chipTitle")} icon={<Folder size={14} />} />
    );
  }
  return (
    <Button
      onClick={onToggle}
      className="max-w-45"
      title={t("chat.workingFolder", { folder: folder.path })}
    >
      <Folder size={12} className="shrink-0" />
      <span className="truncate font-mono">{folder.name}</span>
    </Button>
  );
}
