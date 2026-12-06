import { ImagePlus, Loader2, Trash2 } from "lucide-react";

import type { Bot } from "@/state/store-types";
import { cn } from "@/lib/cn";
import {
  PICKABLE_STATES,
  BOT_COLOR_LABEL,
  colorSwatch,
  BOT_COLOR_NAMES,
  type MascotMotion,
  type MascotState,
} from "@/lib/mascot";
import { BOT_AVATAR_CROPS } from "../../shared/bot-avatar";
import { DEFAULT_MASCOT_BODY, MASCOT_BODIES, MASCOT_BODY_IDS } from "../../shared/mascot-bodies";
import type { BotBodyId } from "../../shared/bot-body";
import { BotAvatar, MascotAvatar } from "./Avatar";
import { AvatarImageGenerator } from "./AvatarImageGenerator";
import { AvatarFraming, RESET_MASCOT_PATCH, useAvatarImage, type AvatarPatch } from "./avatar-editing";
import { t } from "@/lib/i18n";
import { MascotFaceColorPicker } from "./MascotFaceColorPicker";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { IconButton } from "./ui/IconButton";

export function BotProfileAvatarCard({
  bot,
  activeState,
  mascotMotion,
  onPatch,
}: {
  bot: Bot;
  activeState: MascotState;
  mascotMotion: { kind: Exclude<MascotMotion, "none">; nonce: number } | null;
  onPatch: (patch: AvatarPatch) => void;
}) {
  const { fileRef, crop, uploading, generating, setSavingConnection, busy, error, upload, removeImage, generate } = useAvatarImage(bot, onPatch);

  return (
    <div className="overflow-hidden rounded-xl border border-hairline/40 bg-card">
      <div className="flex items-center justify-between border-b border-hairline/40 px-3 py-2.5">
        <span className="rounded-lg bg-control px-3 py-1.5 text-lg font-medium text-ink">{t("botIdentity.avatar")}</span>
        <Button variant="ghost" disabled={busy} onClick={() => onPatch(RESET_MASCOT_PATCH)}>
          {t("botIdentity.resetMascot")}
        </Button>
      </div>

      <div className="p-3">
        {crop !== "mascot" && bot.avatarUrl ? (
          <AvatarFraming bot={bot} disabled={busy} onPatch={onPatch} />
        ) : (
          <div className="flex justify-center py-3">
            <BotAvatar
              bot={bot}
              state={activeState}
              size={112}
              motion={mascotMotion?.kind ?? "none"}
              motionKey={mascotMotion?.nonce ?? 0}
            />
          </div>
        )}

        <div className="mt-2 flex gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="sr-only"
            onChange={(event) => void upload(event.target.files?.[0])}
          />
          <Button size="lg" onClick={() => fileRef.current?.click()} disabled={busy} className="flex-1">
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
            {t("botIdentity.uploadImage")}
          </Button>
          {bot.avatarUrl && (
            <IconButton
              size="lg"
              onClick={removeImage}
              disabled={busy}
              label={t("botIdentity.removeAvatar")}
              title={t("botIdentity.removeImage")}
              className="enabled:hover:text-danger"
              icon={<Trash2 size={14} />}
            />
          )}
        </div>
        <div className="mt-1.5 text-sm text-ink-secondary">{t("botIdentity.imageTypes")}</div>

        <div className="mb-2 mt-4 text-sm font-medium uppercase tracking-caps text-ink-secondary">
          {t("botIdentity.shape")}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {BOT_AVATAR_CROPS.map((candidate) => (
            <Chip
              key={candidate}
              disabled={busy}
              selected={crop === candidate}
              onClick={() => onPatch({ avatarCrop: candidate })}
            >
              {t(`botIdentity.crop.${candidate}` as never)}
            </Chip>
          ))}
        </div>

        {crop === "mascot" && (
          <>
            <MascotFaceColorPicker bot={bot} disabled={busy} onPatch={onPatch} />
            <div className="mb-2 mt-4 text-sm font-medium uppercase tracking-caps text-ink-secondary">
              {t("botIdentity.expression")}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {PICKABLE_STATES.map((expression) => (
                <button
                  key={expression}
                  type="button"
                  disabled={busy}
                  aria-pressed={activeState === expression}
                  onClick={() => onPatch({ mascotExpression: expression })}
                  className={cn(
                    "flex h-14.5 items-center justify-center rounded-xl bg-fill-subtle transition-colors hover:bg-fill disabled:opacity-50",
                    activeState === expression && "ring-2 ring-accent-border",
                  )}
                  title={expression}
                  aria-label={`Use ${expression} expression`}
                >
                  <MascotAvatar color={bot.color} faceColor={bot.mascotFaceColor} bodyId={bot.mascotBody ?? undefined} state={expression} size={42} animated={false} />
                </button>
              ))}
            </div>
          </>
        )}

        <div className="mb-2 mt-4 text-sm font-medium uppercase tracking-caps text-ink-secondary">
          {t("botIdentity.color")}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {BOT_COLOR_NAMES.map((color) => (
            <button
              key={color}
              type="button"
              disabled={busy}
              aria-pressed={bot.color === color}
              onClick={() => onPatch({ color })}
              className={cn(
                "size-10 rounded-full border-2 border-transparent transition-transform hover:scale-110 disabled:opacity-50",
                bot.color === color && "ring-2 ring-accent-border ring-offset-2 ring-offset-card",
              )}
              style={{ background: colorSwatch(color) }}
              title={t(BOT_COLOR_LABEL[color])}
              aria-label={`Use ${color} mascot color`}
            />
          ))}
        </div>

        {crop === "mascot" && (
          <>
            <div className="mb-2 mt-4 text-sm font-medium uppercase tracking-caps text-ink-secondary">
              {t("botIdentity.body")}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {MASCOT_BODY_IDS.map((id) => (
                <BodyButton key={id} id={id} name={MASCOT_BODIES[id].name} bot={bot} busy={busy} onPatch={onPatch} />
              ))}
            </div>
          </>
        )}

        <AvatarImageGenerator
          botLabel={bot.title || bot.name}
          disabled={uploading}
          generating={generating}
          onGenerate={generate}
          onSavingChange={setSavingConnection}
        />

        {error && <div role="alert" className="mt-3 text-sm text-danger">{error}</div>}
      </div>
    </div>
  );
}

function BodyButton({ id, name, bot, busy, onPatch }: {
  id: BotBodyId;
  name: string;
  bot: Bot;
  busy: boolean;
  onPatch: (patch: AvatarPatch) => void;
}) {
  const selected = (bot.mascotBody ?? DEFAULT_MASCOT_BODY) === id;
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={selected}
      aria-label={`Use the ${name} body`}
      onClick={() => onPatch({ mascotBody: id })}
      className={cn(
        "flex items-center justify-center rounded-lg py-1.5 disabled:opacity-50",
        selected ? "bg-fill-strong text-ink" : "text-ink-secondary hover:bg-fill",
      )}
    >
      <MascotAvatar color={bot.color} faceColor={bot.mascotFaceColor} bodyId={id} size={34} animated={false} trackPointer={false} />
    </button>
  );
}
