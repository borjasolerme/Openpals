import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, ImagePlus, Loader2, Trash2 } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { BOT_COLORS, BOT_COLOR_LABEL, BOT_COLOR_NAMES, PICKABLE_STATES, type MascotState } from "@/lib/mascot";
import type { Bot } from "@/state/store-types";
import { DEFAULT_MASCOT_BODY, MASCOT_BODIES, MASCOT_BODY_IDS } from "../../../shared/mascot-bodies";
import type { BotBodyId } from "../../../shared/bot-body";
import { MascotAvatar } from "../Avatar";
import { AvatarImageGenerator } from "../AvatarImageGenerator";
import { AvatarFraming, RESET_MASCOT_PATCH, useAvatarImage, type AvatarPatch } from "../avatar-editing";
import { SegmentedControl } from "../ui/SegmentedControl";
import { tabPanelProps, Tabs } from "../ui/Tabs";
import { MascotFaceColorPicker } from "../MascotFaceColorPicker";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { IconButton } from "../ui/IconButton";

export type AvatarEditorTab = "bot" | "generate" | "upload";

const TABS: ReadonlyArray<readonly [AvatarEditorTab, LocaleKey]> = [
  ["bot", "botPanel.avatar.tabBot"],
  ["generate", "botPanel.avatar.tabGenerate"],
  ["upload", "botPanel.avatar.tabUpload"],
];

const IMAGE_CROPS = ["circle", "rounded", "square"] as const;
const CROP_KEY: Record<(typeof IMAGE_CROPS)[number], LocaleKey> = {
  circle: "botPanel.avatar.circle",
  rounded: "botPanel.avatar.rounded",
  square: "botPanel.avatar.square",
};

const FACE_KEY: Partial<Record<MascotState, LocaleKey>> = {
  idle: "botPanel.face.idle",
  happy: "botPanel.face.happy",
  curious: "botPanel.face.curious",
  drowsy: "botPanel.face.drowsy",
  working: "botPanel.face.working",
  thinking: "botPanel.face.thinking",
  listening: "botPanel.face.listening",
  sleeping: "botPanel.face.sleeping",
  suspicious: "botPanel.face.suspicious",
  proud: "botPanel.face.proud",
};

const faceLabel = (state: MascotState) => {
  const key = FACE_KEY[state];
  return key ? t(key) : state;
};

export function AvatarEditorCard({ bot, activeState, onPatch, onClose }: {
  bot: Bot;
  activeState: MascotState;
  onPatch: (patch: AvatarPatch) => void;
  onClose: () => void;
}) {
  const image = useAvatarImage(bot, onPatch);
  const { fileRef, crop, uploading, generating, setSavingConnection, busy, error, upload, removeImage, generate } = image;
  const showsImage = crop !== "mascot" && Boolean(bot.avatarUrl);
  const [tab, setTab] = useState<AvatarEditorTab>(showsImage ? "upload" : "bot");
  const tabsRef = useRef<HTMLDivElement>(null);
  // The card is a dialog: focus moves into it, onto the tab it opened on, so Escape and Tab work from the start.
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }, []);
  const pickMascot = (patch: AvatarPatch) => onPatch(crop === "mascot" ? patch : { ...patch, avatarCrop: "mascot" });
  const body = bot.mascotBody ?? DEFAULT_MASCOT_BODY;
  const [moreLooks, setMoreLooks] = useState(() => Boolean(bot.mascotExpression && bot.mascotExpression !== "idle"));
  const bodyButton = (id: BotBodyId, name: string) => (
    <button
      key={id}
      type="button"
      disabled={busy}
      aria-pressed={!showsImage && body === id}
      aria-label={`Use the ${name} body`}
      title={name}
      onClick={() => pickMascot({ mascotBody: id })}
      className={cn(
        "flex h-14.5 items-center justify-center rounded-xl disabled:opacity-50",
        !showsImage && body === id ? "bg-fill ring-[1.5px] ring-inset ring-ink/25" : "hover:bg-fill-subtle",
      )}
    >
      <MascotAvatar color={bot.color} faceColor={bot.mascotFaceColor} bodyId={id} size={40} animated={false} trackPointer={false} />
    </button>
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label={t("botPanel.avatar.edit")}
      data-panel-avatar-editor
      onKeyDown={onKeyDown}
      className="popover-surface absolute -inset-x-1 top-20 z-30 overflow-hidden rounded-2xl border border-line bg-menu text-left shadow-lg shadow-black/50"
    >
      <div ref={tabsRef} className="flex items-center justify-between gap-2 border-b border-line-subtle p-2">
        <Tabs id="avatar-editor" label={t("botPanel.avatar.edit")} value={tab} onChange={setTab}
          options={TABS.map(([id, label]) => ({ value: id, label: t(label), attrs: { "data-avatar-tab": id } }))} />
        <Button
          variant="ghost"
          data-avatar-reset
          disabled={busy}
          onClick={() => onPatch(RESET_MASCOT_PATCH)}
          className="shrink-0"
        >
          {t("botPanel.avatar.reset")}
        </Button>
      </div>

      <div {...tabPanelProps("avatar-editor", tab)} className="p-3">
        {tab === "bot" && (
          <>
            <div className="grid grid-cols-5 gap-1.5">
              {MASCOT_BODY_IDS.map((id) => bodyButton(id, MASCOT_BODIES[id].name))}
            </div>
            <div className="flex flex-wrap justify-center gap-2 px-1 pb-1 pt-3.5">
              {BOT_COLOR_NAMES.map((color) => (
                <button
                  key={color}
                  type="button"
                  disabled={busy}
                  aria-pressed={bot.color === color}
                  aria-label={`Use ${color} mascot color`}
                  title={t(BOT_COLOR_LABEL[color])}
                  onClick={() => pickMascot({ color })}
                  className={cn(
                    "size-6 rounded-full disabled:opacity-50",
                    bot.color === color && "ring-2 ring-ink/80 ring-offset-2 ring-offset-menu",
                  )}
                  style={{ background: BOT_COLORS[color] }}
                />
              ))}
            </div>
            <MascotFaceColorPicker bot={bot} disabled={busy} onPatch={pickMascot} />
            <Button
              variant="ghost"
              size="sm"
              data-avatar-more
              aria-expanded={moreLooks}
              onClick={() => setMoreLooks((open) => !open)}
              className="mx-auto mt-2.5 flex"
            >
              {t("botPanel.avatar.more")}
              <ChevronDown size={13} aria-hidden="true" className={cn("transition-transform", moreLooks && "rotate-180")} />
            </Button>
            {moreLooks && (
              <div data-avatar-more-looks>
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2.5" role="group" aria-label={t("botPanel.avatar.face")}>
                  <span className="mr-0.5 text-sm text-ink-tertiary">{t("botPanel.avatar.face")}</span>
                  {PICKABLE_STATES.map((expression) => (
                    <Chip
                      key={expression}
                      size="sm"
                      disabled={busy}
                      data-avatar-face={expression}
                      selected={activeState === expression}
                      onClick={() => pickMascot({ mascotExpression: expression })}
                    >
                      {faceLabel(expression)}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === "generate" && (
          <div className="[&>div:first-child]:mt-0 [&>div:first-child]:border-0 [&>div:first-child]:pt-0">
            <AvatarImageGenerator
              botLabel={bot.title || bot.name}
              disabled={uploading}
              generating={generating}
              onGenerate={generate}
              onSavingChange={setSavingConnection}
            />
          </div>
        )}

        {tab === "upload" && (
          <>
            {showsImage && <AvatarFraming bot={bot} disabled={busy} onPatch={onPatch} />}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="sr-only"
              onChange={(event) => void upload(event.target.files?.[0])}
            />
            <button
              type="button"
              data-avatar-drop
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void upload(event.dataTransfer.files?.[0]);
              }}
              className="flex w-full flex-col items-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-line-strong px-3 py-6 text-center text-base text-ink-secondary hover:border-ink/25 hover:text-ink disabled:opacity-50"
            >
              {uploading ? <Loader2 size={22} className="animate-spin" /> : <ImagePlus size={22} />}
              <span>{t("botPanel.avatar.drop")}</span>
              <span className="text-sm text-ink-tertiary">{t("botPanel.avatar.types")}</span>
            </button>
            <div className="mt-2.5 flex items-center gap-2.5">
              <span className="shrink-0 text-sm text-ink-secondary">{t("botPanel.avatar.shape")}</span>
              <SegmentedControl
                fill
                attr="data-avatar-crop"
                label={t("botPanel.avatar.shape")}
                value={showsImage ? crop : null}
                onChange={(next) => onPatch({ avatarCrop: next })}
                options={IMAGE_CROPS.map((value) => ({ value, label: t(CROP_KEY[value]), disabled: busy || !bot.avatarUrl }))}
              />
              {bot.avatarUrl && (
                <IconButton
                  size="lg"
                  onClick={removeImage}
                  disabled={busy}
                  label="Remove custom avatar image"
                  title={t("botPanel.avatar.remove")}
                  className="shrink-0 enabled:hover:text-danger"
                  icon={<Trash2 size={14} />}
                />
              )}
            </div>
            {!showsImage && <p className="mt-2 text-sm text-ink-tertiary">{t("botPanel.avatar.uploadHint")}</p>}
          </>
        )}

        {error && <div role="alert" className="mt-3 text-sm text-danger">{error}</div>}
      </div>
    </div>
  );
}
