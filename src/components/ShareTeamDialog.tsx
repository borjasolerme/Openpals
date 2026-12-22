import { Check, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { t, tFromServer } from "@/lib/i18n";
import {
  describePart,
  describeSkip,
  notesLine,
  preparePictures,
  requestedSkills,
  saveShareFile,
  SHARE_DIALOG_DEFAULTS,
  SHARE_VIEW_START,
  shareAnswered,
  shareRefused,
  shareRequestBody,
  tickedSkills,
  type ShareChoices,
  type ShareResponse,
  type ShareView,
} from "@/lib/team-share";
import { api, useStore } from "@/state/store";
import type { NewBotDefaults } from "../../shared/new-bot-defaults";
import { Button } from "./ui/Button";
import { Checkbox } from "./ui/Checkbox";
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogPanel } from "./ui/Dialog";
import { Input, TextArea } from "./ui/Input";
import { Spinner } from "./ui/Spinner";

export function ShareTeamContents({ preview, includeMemory, localSkips }: {
  preview: ShareResponse;
  includeMemory: boolean;
  localSkips: string[];
}) {
  const pkg = preview.document.package;
  const counts = preview.summary.counts;
  const pictures = pkg.agents.filter((agent) => agent.appearance.avatar).length;
  const notes = pkg.agents.reduce((total, agent) => total + Object.keys(agent.seed?.memory ?? {}).length, 0);
  const rows: Array<[string, string]> = [
    [t("teamShare.part.bots"), `${counts.bots} · ${preview.summary.botNames.join(", ")}`],
    [t("teamShare.part.skills"), String(counts.skills)],
    [t("teamShare.part.playbooks"), String(counts.playbooks)],
    [t("teamShare.part.rooms"), String(counts.rooms)],
    [t("teamShare.part.routines"), String(counts.routines)],
    [t("teamShare.part.brief"), pkg.team?.brief ? t("teamShare.yes") : t("teamShare.none")],
    [t("teamShare.part.connections"), String(counts.connections)],
    [t("teamShare.part.pictures"), String(pictures)],
    [t("teamShare.part.notes"), includeMemory ? String(notes) : t("teamShare.none")],
    ...(counts.presets ? [[t("teamShare.part.presets"), `${counts.presets} · ${preview.summary.presetNames.join(", ")}`] as [string, string]] : []),
  ];
  const skipped = [...localSkips, ...preview.skipped.map((skip) => describeSkip(skip, preview.document))];
  return (
    <div>
      <div className="text-sm font-medium text-ink-secondary">{t("teamShare.included")}</div>
      <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 rounded-xl bg-raised/45 px-4 py-3 text-base">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-secondary">{label}</dt>
            <dd className="max-w-65 truncate text-right text-ink" title={value}>{value}</dd>
          </div>
        ))}
      </dl>
      {pkg.connections?.length ? (
        // Security: the whole address shows before Save, since hosted server URLs often carry a key.
        <div className="mt-3 text-base text-ink-secondary">
          <div className="font-medium text-ink">{t("teamShare.addresses")}</div>
          <ul className="mt-1 space-y-0.5">
            {pkg.connections.map((connection) => (
              <li key={connection.key} className="break-all"><span className="text-ink">{connection.label}</span> · {connection.mcp.url}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-3 flex items-start gap-2 text-base leading-relaxed text-ink-secondary">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-success" />
        <span>{t("teamShare.never")}</span>
      </p>
      {preview.redacted.length > 0 && (
        <div className="mt-3 rounded-xl border border-hairline px-4 py-3 text-base text-ink-secondary">
          <div className="font-medium text-ink">{t("teamShare.redacted")}</div>
          <ul className="mt-1 list-disc pl-5">
            {preview.redacted.map((part) => <li key={part}>{describePart(part, preview.document)}</li>)}
          </ul>
        </div>
      )}
      {skipped.length > 0 && (
        <div className="mt-3 rounded-xl border border-hairline px-4 py-3 text-base text-ink-secondary">
          <div className="font-medium text-ink">{t("teamShare.skipped")}</div>
          <ul className="mt-1 list-disc pl-5">
            {skipped.map((line, index) => <li key={`${line}-${index}`}>{line}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ShareSkillChoices({ available, ticked, counted, onToggle }: {
  available: readonly string[];
  ticked: ReadonlySet<string>;
  counted: boolean;
  onToggle: (skill: string) => void;
}) {
  return (
    <div>
      <div className="font-medium">{t("teamShare.includeSkills")}</div>
      {counted && available.length === 0 && <p className="mt-1 text-sm text-ink-secondary">{t("teamShare.noSkills")}</p>}
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {available.map((skill) => (
          <label key={skill} className="flex items-center gap-1.5 text-base">
            <Checkbox checked={ticked.has(skill)} onChange={() => onToggle(skill)} />
            {skill}
          </label>
        ))}
      </div>
    </div>
  );
}

/** Shares every visible bot as one team. */
export function ShareTeamDialog({ onClose }: { onClose: () => void }) {
  const { state } = useStore();
  const teamBots = useMemo(
    () => state.bots.filter((bot) => !bot.hidden),
    [state.bots],
  );
  const botNames = useMemo(() => new Map(teamBots.map((bot) => [bot.id, bot.name])), [teamBots]);
  const [name, setName] = useState(t("teamLibrary.yourBots"));
  const [tagline, setTagline] = useState("");
  const [summary, setSummary] = useState("");
  const [release, setRelease] = useState("");
  const [notes, setNotes] = useState("");
  const [includePictures, setIncludePictures] = useState<boolean>(SHARE_DIALOG_DEFAULTS.includePictures);
  const [includeMemory, setIncludeMemory] = useState<boolean>(SHARE_DIALOG_DEFAULTS.includeMemory);
  const [includePreset, setIncludePreset] = useState(false);
  const [presetPicture, setPresetPicture] = useState<{ dataUrl?: string } | null>(null);
  const [skillChoice, setSkillChoice] = useState<Set<string> | null>(null);
  const [pictures, setPictures] = useState<{ avatars: Record<string, string>; skipped: string[] } | null>(null);
  const [view, setView] = useState<ShareView>(SHARE_VIEW_START);
  const { preview, available, included, error } = view;
  const setError = (message: string) => setView((current) => ({ ...current, error: message }));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<ShareResponse | null>(null);
  const request = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void preparePictures(teamBots).then((result) => {
      if (cancelled) return;
      setPictures({
        avatars: result.avatars,
        skipped: result.skipped.map((skip) =>
          `${botNames.get(skip.botId) ?? skip.botId} · ${t("teamShare.field.picture")} — ${tFromServer(`teamShare.skip.${skip.reason}`, skip.reason)}`),
      });
    }).catch(() => {
      if (!cancelled) setPictures({ avatars: {}, skipped: [] });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!includePreset || presetPicture) return;
    let cancelled = false;
    void api<{ defaults: NewBotDefaults }>("/api/bot-defaults")
      .then(({ defaults }) => preparePictures([{ id: "defaults", avatarUrl: defaults.profile.avatarUrl, avatarCrop: defaults.profile.avatarCrop }]))
      .then((prepared) => { if (!cancelled) setPresetPicture({ dataUrl: prepared.avatars.defaults }); })
      .catch(() => { if (!cancelled) setPresetPicture({}); });
    return () => { cancelled = true; };
  }, [includePreset, presetPicture]);

  const choices = useCallback((dryRun: boolean): ShareChoices => ({
    name,
    tagline,
    summary,
    release,
    notes,
    skills: requestedSkills(skillChoice, available),
    includeMemory,
    ...(includePictures && pictures ? { avatars: pictures.avatars } : {}),
    ...(includePreset ? { includeDefaultsPreset: true, ...(includePictures && presetPicture?.dataUrl ? { presetAvatar: presetPicture.dataUrl } : {}) } : {}),
    dryRun,
  }), [name, tagline, summary, release, notes, skillChoice, available, includeMemory, includePictures, pictures, includePreset, presetPicture]);

  useEffect(() => {
    if (!pictures) return;
    if (includePreset && !presetPicture) { setView((current) => ({ ...current, preview: null })); return; }
    const id = ++request.current;
    const all = skillChoice === null;
    const timer = window.setTimeout(() => {
      api<ShareResponse>("/api/teams/export", { method: "POST", body: JSON.stringify(shareRequestBody({ ...choices(true), release: undefined })) })
        .then((result) => {
          if (id !== request.current) return;
          setView((current) => shareAnswered(current, result, all));
          setRelease((current) => current || result.document.package.release);
        })
        .catch((cause) => {
          if (id !== request.current) return;
          setView((current) => shareRefused(current, cause));
        });
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pictures, skillChoice, includeMemory, includePictures, includePreset, presetPicture]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await api<ShareResponse>("/api/teams/export", { method: "POST", body: JSON.stringify(shareRequestBody(choices(false))) });
      saveShareFile(result.filename, result.document);
      setSaved(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  const ticked = tickedSkills(skillChoice, included, available);
  const toggleSkill = (skill: string) => {
    const next = new Set(ticked);
    if (next.has(skill)) next.delete(skill);
    else next.add(skill);
    setSkillChoice(next);
  };

  return (
    <Dialog open onClose={onClose} busy={saving}>
      {(panelRef, close) => <DialogPanel ref={panelRef} size="lg">
        <DialogHeader title={t("teamShare.title", { name: t("teamLibrary.yourBots") })} description={t("teamShare.intro")} onClose={close} closeLabel={t("teamShare.close")} closeDisabled={saving} />
        {saved ? (
          <DialogBody>
            <p className="flex items-center gap-2 text-lg font-medium text-ink"><Check size={16} className="text-success" />{t("teamShare.saved", { filename: saved.filename })}</p>
            <p className="mt-1 text-base leading-relaxed text-ink-secondary">{t("teamShare.savedHint")}</p>
            <div className="mt-4">
              <ShareTeamContents preview={saved} includeMemory={includeMemory} localSkips={includePictures ? pictures?.skipped ?? [] : []} />
            </div>
          </DialogBody>
        ) : (
          <DialogBody>
            {preview
              ? <ShareTeamContents preview={preview} includeMemory={includeMemory} localSkips={includePictures ? pictures?.skipped ?? [] : []} />
              : !error && <div className="flex items-center gap-2 py-6 text-base text-ink-secondary"><Spinner size={16} />{t("teamShare.preparing")}</div>}

            <fieldset className="mt-4 space-y-2 text-base" disabled={saving}>
              <label className="flex items-center gap-2">
                <Checkbox checked={includePictures} onChange={(event) => setIncludePictures(event.target.checked)} />
                {t("teamShare.includePictures")}
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={includeMemory} onChange={(event) => setIncludeMemory(event.target.checked)} />
                {t("teamShare.includeNotes")}
              </label>
              <p className="pl-6 text-sm leading-relaxed text-ink-secondary">{notesLine(includeMemory)}</p>
              <ShareSkillChoices available={available ?? []} ticked={ticked} counted={available !== null} onToggle={toggleSkill} />
              <label className="flex items-center gap-2 pt-1">
                <Checkbox checked={includePreset} onChange={(event) => setIncludePreset(event.target.checked)} />
                {t("teamShare.includePreset")}
              </label>
              {includePreset && <p className="pl-6 text-sm leading-relaxed text-ink-secondary">{t("teamShare.presetHint")}</p>}
            </fieldset>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-base text-ink-secondary">{t("teamShare.name")}
                <Input value={name} maxLength={100} disabled={saving} onChange={(event) => setName(event.target.value)} className="mt-1" />
              </label>
              <label className="block text-base text-ink-secondary">{t("teamShare.release")}
                <Input value={release} maxLength={20} disabled={saving} placeholder="1.0.0" onChange={(event) => setRelease(event.target.value)} className="mt-1" />
              </label>
            </div>
            <p className="mt-1 text-sm text-ink-secondary">{t("teamShare.releaseHint")}</p>
            <label className="mt-3 block text-base text-ink-secondary">{t("teamShare.notes")}
              <TextArea value={notes} maxLength={4000} rows={2} disabled={saving} onChange={(event) => setNotes(event.target.value)} className="mt-1" />
            </label>
            <label className="mt-3 block text-base text-ink-secondary">{t("teamShare.tagline")}
              <Input value={tagline} maxLength={160} disabled={saving} onChange={(event) => setTagline(event.target.value)} className="mt-1" />
            </label>
            <label className="mt-3 block text-base text-ink-secondary">{t("teamShare.summary")}
              <TextArea value={summary} maxLength={2000} rows={2} disabled={saving} onChange={(event) => setSummary(event.target.value)} className="mt-1" />
            </label>
          </DialogBody>
        )}

        {error && <p role="alert" className="mx-6 mb-4 rounded-lg bg-danger/10 px-3 py-2 text-base text-danger">{error}</p>}
        <DialogFooter>
          {saved ? (
            <Button variant="primary" onClick={close}>{t("teamShare.done")}</Button>
          ) : (
            <>
              <Button disabled={saving} onClick={close}>{t("common.cancel")}</Button>
              <Button variant="primary" disabled={!preview || !name.trim()} pending={saving} onClick={() => void save()}>{t("teamShare.save")}</Button>
            </>
          )}
        </DialogFooter>
      </DialogPanel>}
    </Dialog>
  );
}
