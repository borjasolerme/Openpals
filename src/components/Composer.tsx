import { dictationShortcutLabel, useComposerDictation, useDictationShortcut } from "@/lib/use-composer-dictation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, Paperclip, Square, X } from "lucide-react";
import { sameFields, useStoreDispatch, useStoreSelector } from "@/state/store-select"; import { useStoreRef } from "@/state/store-ref"; import { sameDrawnBots } from "@/lib/drawn-bots";
import { visibleMessages } from "@/state/store";
import { currentTaskBot } from "@/state/current-task-bot";
import type { Bot, Group, InstanceInfo, Message } from "@/state/store-types";
import { useOpenStage } from "@/lib/file-stage";
import { cn } from "@/lib/cn";
import { PHONE_LAYOUT, useMediaQuery } from "@/lib/use-media-query";
import { useHeldMenuMotion } from "./MenuMotion";
import { ELEVATED_CARD, ELEVATED_FLOAT } from "./elevated";
import { activeLocale, t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { imeComposing, sendKeyLabel, sendsMessage, useSendKey } from "@/lib/send-key";
import { alternateSend, alternateSendLabel, useFollowUpDefault } from "@/lib/follow-up"; import { followUpChoices, resolveFollowUp, type FollowUp } from "../../shared/follow-up";
import {
  appendDraftAttachments,
  prependComposerDraft,
  useComposerDraft,
  useComposerChannelMode,
  useDraftAttachmentPending,
  restoreComposerDraft,
} from "@/lib/drafts";
import { sendOrKeep } from "@/lib/failed-sends";
import { MentionMenu, type MentionChoice } from "./MentionMenu";
import { SlashCommandMenu } from "./SlashCommandMenu";
import { MentionTextarea } from "./MentionTextarea";
import { ComposerAttachments } from "./ComposerAttachments";
import { useComposerFiles } from "./composer-files";
import { ComposerFileDrop } from "./ComposerFileDrop";
import { ComposerRecordingPill } from "./ComposerRecordingPill";
import { PointedChips } from "./app/PointedChips"; import { SetupRequestChip, setupRequestPlaceholder } from "./SetupOffer";
import { takePointedChips } from "@/lib/pointed-chips";
import { splitTranscriptCitations, type CitationAttachment } from "@/lib/citations";
import { PlaceChip } from "./PlaceChip";
import { ApprovalModeSelector } from "./ApprovalModeSelector";
import { approvalModeFor } from "../../shared/approval-mode";
import { answerableInWords, typedAnswer } from "../../shared/live-approval";
import { useOnCall } from "@/lib/call";
import { isLiveCallRunning, useLiveMedia } from "@/lib/live-call-media";
import {
  appendPastedText,
  composeMessage,
  dataContextFor,
  discardUnsentUpload,
  composerShouldRefocus,
  composerTakesFocusOnOpen,
  replyTargetTakesFocus,
  isLongPaste,
  pasteAttachment,
  releaseAttachmentImagePreview,
  type PasteAttachment,
} from "@/lib/composer-attachments";
import { goalCoordinatorForComposer, jevRoomRoutingOn, openTaskWorking, roomRouteForComposer } from "@/lib/group-routing";
import { composerPlaceholder, QUIET_CALL, sendLabels, SIMPLE_COMPOSER, SIMPLE_CONTROL, simplePillRadius, slotColors, TAKING_DROP } from "./composer-simple";
import { ComposerRoundButton, ComposerRoundSlot, FollowUpChooser, followUpTitle, type RoundAction } from "./ComposerSendButton";
import { PendingApprovalActions, PendingApprovalPanel, pendingApprovals } from "./PendingApproval";
import { CallButton } from "./CallView";
import { GroupCallButton } from "./GroupCallView";
import { ApprovalChip, ComposerPlusMenu, GoalToggle, TeachTaskButton } from "./ComposerPlusMenu";
import { PhonePlus } from "./PhonePlus";
import { useThreadApproval } from "./thread-approval";
import { useGlidingPill, useStackedField } from "./composer-wrap";
import { useDesktopCapabilities } from "./DesktopCapabilities";
import { ComposerReplyStrip } from "./ReplyQuote";
import { escapeCancelsReply } from "@/lib/replies";
import {
  QueuedComposerMessages,
  composerCanSteerQueuedMessages,
  doubleEnterSteerWindowExpiresAt,
  doubleEnterSteersQueue, queuedImageNeedsStop,
  roomSteersQueued,
} from "./ComposerQueuedMessages";
import { skillAuthoringEnabled } from "@/lib/feature-flags";
import { mentionChoicesForQuery, mentionQueryAt } from "@/lib/mentions"; import { mentionPicksFor } from "@/lib/mention-picks";
import {
  composerSlashTrigger,
  goalTextFromComposer,
  replaceComposerSlashTrigger,
  skillSlashCommands,
  slashCommandMatches,
  type ComposerSlashCommand,
} from "@/lib/composer-commands";
import { useSlashSkills } from "@/lib/use-slash-skills";
import { IconButton } from "./ui/IconButton";
import { randomUuid } from "@/lib/random-uuid";

const onTouchScreen = () => window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ?? false;

const supportsAgents = (instances: InstanceInfo[], candidate?: Bot) =>
  Boolean(candidate && instances.find((instance) => instance.instanceId === candidate.modelSelection.instanceId)?.capabilities?.agentsMcp);

export function Composer({
  bot: profile,
  group,
  members,
  onEditLast,
  replyTo,
  onClearReply,
  locked: setupLocked = false,
}: {
  bot?: Bot;
  group?: Group;
  members?: Bot[];
  onEditLast?: () => void;
  replyTo?: Message | null;
  onClearReply?: () => void;
  locked?: boolean;
}) {
  const bot = profile ? currentTaskBot(profile) : undefined;
  const locked = setupLocked || Boolean(bot?.awaitingThreadSnapshot);
  const state = useStoreSelector((s) => ({ instances: s.instances, config: s.config, queued: s.pendingQueued[group?.threadId ?? bot?.threadId ?? ""] }), sameFields), dispatch = useStoreDispatch(), store = useStoreRef(), bots = useStoreSelector((s) => s.bots, sameDrawnBots);
  const aboutFile = useOpenStage() !== null;
  const { capabilities } = useDesktopCapabilities();
  const advanced = useAdvancedMode();
  // On a phone the composer is a dock: a round + (attach and every other tool), then one pill with the field, the mic and the voice button.
  const singleRow = useMediaQuery(PHONE_LAYOUT);
  // Simple mode on a wider screen: one pill holding a round +, the field, the mic and one round button in the bot's colour.
  const simpleDock = !advanced && !singleRow;
  const sendKey = useSendKey(); const followUpDefault = useFollowUpDefault();
  const sendLabel = sendKeyLabel(sendKey);
  const threadId = group?.threadId ?? bot?.threadId ?? "";
  const currentGroupTask = group?.tasks?.find((task) => task.threadId === threadId);
  const groupBusyBotId = currentGroupTask?.busyBotId ?? (currentGroupTask?.working ? group?.busyBotId : (group?.threadId === threadId ? group?.busyBotId : null));
  const groupWorking = group ? openTaskWorking(group) : false;
  const busy = group ? Boolean(groupWorking || groupBusyBotId) : Boolean(bot?.busy);
  const steerInstanceId = group
    ? members?.find((member) => member.id === groupBusyBotId)?.modelSelection.instanceId
    : bot?.modelSelection.instanceId;
  const steerCapabilities = state.instances.find((i) => i.instanceId === steerInstanceId)?.capabilities;
  const canSteer = steerCapabilities?.queueing === true;
  const composerTask = profile?.tasks?.find((task) => task.threadId === threadId);
  // Visible branch only: an approval left on an abandoned branch must not block the composer.
  const approvals = pendingApprovals(group ? group.messages : bot ? visibleMessages(bot) : []);
  const approval = approvals[0];
  const blocking = Boolean(approval);
  const approvalBot = group
    ? members?.find((member) => member.id === approval?.message.from?.botId) ??
      members?.find((member) => member.id === groupBusyBotId)
    : bot;
  const busyName = group
    ? (members?.find((b) => b.id === groupBusyBotId)?.name ??
      (groupWorking ? t("composer.busy.team") : t("composer.busy.aBot")))
    : (bot?.name ?? t("composer.busy.theBot"));
  const draftId = group
    ? `group:${group.id}:${group.threadId}`
    : `bot:${bot?.id ?? ""}:${bot?.threadId ?? ""}`;
  const [text, setText, attachments, setAttachments] = useComposerDraft(
    draftId,
    !group && bot ? `bot:${bot.id}` : undefined,
  );
  const attachmentPending = useDraftAttachmentPending(draftId);
  const picks = mentionPicksFor(draftId);
  const [channelMode, setChannelMode] = useComposerChannelMode(draftId);
  const removeAttachment = useCallback(
    (id: string) => {
      const removed = attachments.find((attachment) => attachment.id === id);
      if (removed?.kind === "image") releaseAttachmentImagePreview(removed);
      if (removed) discardUnsentUpload(removed);
      setAttachments((prev) => prev.filter((attachment) => attachment.id !== id));
    },
    [attachments, setAttachments],
  );
  const displayPasteInChatBox = useCallback(
    function displayPasteInChatBox(attachment: PasteAttachment) {
      const nextText = appendPastedText(text, attachment.text);
      setText(nextText);
      setAttachments((prev) => prev.filter((a) => a.id !== attachment.id));
      setCaret(nextText.length);
      setDismissedAt(null);
      requestAnimationFrame(() => {
        const input = inputRef.current;
        if (!input) return;
        input.focus();
        input.setSelectionRange(nextText.length, nextText.length);
      });
    },
    [text, setText, setAttachments],
  );
  const dictation = useComposerDictation({ draftId, text, onText: setText, available: capabilities.dictation.available });
  const { recording, stop: stopDictation } = dictation;
  const [caret, setCaret] = useState(0);
  const [dropping, setDropping] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [dismissedSlashAt, setDismissedSlashAt] = useState<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stacked = useStackedField(inputRef, { on: !singleRow, untilEmpty: simpleDock }, text);
  const tall = useGlidingPill(shellRef, contentRef, simpleDock) || (simpleDock && stacked);
  const draftIdRef = useRef(draftId);
  draftIdRef.current = draftId;
  const caretRef = useRef(0);
  caretRef.current = caret;
  const refocusInput = useCallback(() => {
    requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input || input.disabled || !composerShouldRefocus(document.activeElement, input)) return;
      const at = Math.min(caretRef.current, input.value.length);
      input.focus();
      input.setSelectionRange(at, at);
    });
  }, []);
  // Touch screens are skipped: focusing there pops the on-screen keyboard over the conversation.
  useEffect(() => {
    if (onTouchScreen()) return;
    const frame = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input || input.disabled || !composerTakesFocusOnOpen(document.activeElement, input)) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const replyToId = replyTo?.id ?? null;
  const focusedReplyRef = useRef(replyToId);
  useEffect(() => {
    const previous = focusedReplyRef.current;
    focusedReplyRef.current = replyToId;
    if (!replyTargetTakesFocus(previous, replyToId)) return;
    if (onTouchScreen()) return;
    const frame = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input || input.disabled || !composerTakesFocusOnOpen(document.activeElement, input)) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
    return () => cancelAnimationFrame(frame);
  }, [replyToId]);
  const mentionListRef = useRef<HTMLDivElement>(null);
  const commandListRef = useRef<HTMLDivElement>(null);

  const botSupportsImages = (candidate?: Bot) =>
    Boolean(
      candidate &&
        state.instances.find((i) => i.instanceId === candidate.modelSelection.instanceId)?.capabilities?.images,
    );
  const imageTargetsSupport = (message: string, mode: "chat" | "goal") => {
    if (!group) return botSupportsImages(bot);
    if (mode === "goal") {
      return botSupportsImages(goalCoordinatorForComposer(message, members ?? [], group, picks.ids(message)) ?? undefined);
    }
    const route = roomRouteForComposer(message, members ?? [], group, picks.ids(message));
    return route.ambiguous || (route.responders.length > 0 && route.responders.every(botSupportsImages));
  };
  const typedGoalText = !group?.dm ? goalTextFromComposer(text) : null;
  const effectiveText = typedGoalText ?? text;
  const effectiveChannelMode = typedGoalText !== null ? "goal" : channelMode;
  const engineSupportsImages = imageTargetsSupport(effectiveText, effectiveChannelMode);

  const slash = composerSlashTrigger(text, caret);
  const locale = activeLocale();
  const slashSkills = useSlashSkills(group ? undefined : bot?.id, threadId, Boolean(slash) && slash?.start !== dismissedSlashAt);
  const canLearn = skillAuthoringEnabled(state.config) &&
    (group ? (members ?? []).some((member) => supportsAgents(state.instances, member)) : supportsAgents(state.instances, bot));
  const commandCandidates = useMemo(() => {
    if (!slash || slash.start === dismissedSlashAt) return [];
    const available: ComposerSlashCommand[] = [];
    const builtIns = slash.start === 0; // Built-in commands only work at the start of a message; skills can be named anywhere.
    if (builtIns && !group?.dm) available.push({
      kind: "command",
      id: "goal",
      label: "/goal",
      description: t(group ? "composer.command.goalDesc" : "composer.command.goalBotDesc"),
    });
    if (builtIns && canLearn) {
      available.push({
        kind: "command",
        id: "learn",
        label: "/learn",
        description: t("composer.command.learnDesc"),
      });
    }
    if (builtIns && !group && supportsAgents(state.instances, bot)) available.push({
      kind: "command",
      id: "setup",
      label: "/setup",
      description: t("composer.command.setupDesc"),
    });
    available.push(...skillSlashCommands(slashSkills));
    return available.filter((command) => slashCommandMatches(command, slash.query));
  }, [slash, dismissedSlashAt, group, bot, canLearn, state.instances, locale, slashSkills]);
  const commandPickerOpen = commandCandidates.length > 0;
  const noCommands = !commandPickerOpen && Boolean(slash?.query) && slash?.start !== dismissedSlashAt;

  const mention = mentionQueryAt(text, caret);
  const candidates = useMemo(() => {
    if (!mention || mention.start === dismissedAt) return [];
    const pool: MentionChoice[] = group
      ? [
          ...(!group.dm ? [{ id: "__everyone__", name: "everyone" }] : []),
          ...(members ?? []).map((member) => ({ id: member.id, name: member.name, bot: member })),
        ]
      : bots
          .filter((member) => member.id !== bot?.id && !member.hidden)
          .map((member) => ({ id: member.id, name: member.name, bot: member }));
    return mentionChoicesForQuery(pool, mention.query);
  }, [mention, dismissedAt, bots, bot?.id, group, members]);
  const mentionEveryoneCount = (members ?? []).filter((member) => !member.hidden).length;
  const mentionPickerOpen = candidates.length > 0;
  // A finished mention keeps matching its @ while the message goes on, so only a single unmatched word counts.
  const noMentions = !mentionPickerOpen && Boolean(mention?.query) && !/\s/.test(mention?.query ?? "") && mention?.start !== dismissedAt;
  const commandMenu = useHeldMenuMotion(commandPickerOpen || noCommands ? commandCandidates : null);
  const mentionMenu = useHeldMenuMotion(mentionPickerOpen || noMentions ? candidates : null);

  useEffect(
    () => setHighlight(0),
    [mention?.start, mention?.query, slash?.start, slash?.query],
  );

  useEffect(() => {
    if (!commandPickerOpen) return;
    setHighlight((current) => Math.min(current, commandCandidates.length - 1));
  }, [commandCandidates.length, commandPickerOpen]);

  useEffect(() => {
    if (!commandPickerOpen) return;
    commandListRef.current
      ?.querySelector<HTMLElement>(`[data-command-index="${highlight}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight, commandPickerOpen]);

  useEffect(() => {
    if (!mentionPickerOpen) return;
    mentionListRef.current
      ?.querySelector<HTMLElement>(`[data-mention-index="${highlight}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight, mentionPickerOpen]);

  const pickMention = (peer: MentionChoice) => {
    if (!mention) return;
    const after = text.slice(caret);
    const next = `${text.slice(0, mention.start)}@${peer.name} ${after}`;
    picks.pick(peer); setText(next);
    const newCaret = mention.start + peer.name.length + 2;
    setCaret(newCaret);
    setDismissedAt(mention.start);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(newCaret, newCaret);
    });
  };

  const pickCommand = (command: ComposerSlashCommand | undefined) => {
    if (!slash || !command) return;
    const spaceAfter = /^\s/.test(text.slice(slash.end)) ? "" : " ";
    const replacement = command.kind === "skill" ? `${command.label}${spaceAfter}`
      : command.id === "learn" ? "/learn " : command.id === "setup" ? "/setup " : "";
    const next = replaceComposerSlashTrigger(text, slash, replacement);
    setText(next.text);
    setCaret(next.caret);
    setDismissedSlashAt(slash.start);
    setChannelMode(command.kind === "command" && command.id === "goal" ? "goal" : "chat");
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };
  const teachTask = () => {
    const learn = "/learn ";
    setText(learn + text.replace(/^\/learn\s*/, "").trimStart());
    setCaret(learn.length);
    setChannelMode("chat");
    requestAnimationFrame(() => { inputRef.current?.focus(); inputRef.current?.setSelectionRange(learn.length, learn.length); });
  };

  const queuedMessages = state.queued ?? [];
  const pendingCount = queuedMessages.length, queuedImagesNeedStop = queuedImageNeedsStop(queuedMessages[0]?.text, steerCapabilities?.steerImages, Boolean(group));
  const canSteerQueued = composerCanSteerQueuedMessages(
    busy,
    locked,
    pendingCount,
    blocking,
  );
  const roomSteers = Boolean(group) && roomSteersQueued(canSteer, groupBusyBotId);
  const [steering, setSteering] = useState(false);
  const interruptTurn = () => {
    if (group) dispatch({ type: "interruptGroup", groupId: group.id, threadId });
    else if (bot) dispatch({ type: "interrupt", botId: bot.id, threadId });
  };
  const queueHeadId = queuedMessages[0]?.queueId;
  const steerQueued = () => {
    if (!queueHeadId) return;
    setSteering(true);
    const settle = () => setSteering(false);
    if (group) {
      if (roomSteers) dispatch({ type: "steerGroupQueued", groupId: group.id, threadId, queueId: queueHeadId, onError: settle, onSettled: settle });
      else settle();
    } else if (bot && canSteer && !queuedImagesNeedStop) {
      dispatch({ type: "steerQueued", botId: bot.id, threadId, queueId: queueHeadId, onError: settle, onSettled: settle });
    } else if (bot) {
      dispatch({ type: "interrupt", botId: bot.id, threadId, onError: settle });
    }
  };
  useEffect(() => setSteering(false), [threadId, queueHeadId]);
  // Only a confirmed removal hands the words back, so a message that already drained into a turn is never resent.
  const editQueued = (queueId: string) => {
    const queued = queuedMessages.find((item) => item.queueId === queueId);
    if (!queued) return;
    const targetDraftId = draftId;
    const onCancelled = () => {
      const cited = splitTranscriptCitations(queued.text);
      if (cited.display) prependComposerDraft(targetDraftId, cited.display);
      appendDraftAttachments(targetDraftId, cited.citations);
      if (targetDraftId !== draftIdRef.current) return;
      requestAnimationFrame(() => {
        const input = inputRef.current;
        if (!input) return;
        input.focus();
        input.setSelectionRange(cited.display.length, cited.display.length);
      });
    };
    if (group) dispatch({ type: "cancelGroupQueued", groupId: group.id, threadId, queueId, onCancelled });
    else if (bot) dispatch({ type: "cancelQueued", botId: bot.id, threadId, queueId, onCancelled });
  };
  const steerAgainUntilRef = useRef(0);
  const prevPendingCountRef = useRef(pendingCount);
  useEffect(() => {
    const expiresAt = doubleEnterSteerWindowExpiresAt(
      prevPendingCountRef.current,
      pendingCount,
      busy,
      group ? roomSteers : canSteer,
    );
    if (expiresAt !== null) steerAgainUntilRef.current = expiresAt;
    prevPendingCountRef.current = pendingCount;
  }, [pendingCount, busy, canSteer, group, roomSteers]);
  useEffect(() => {
    if (!busy || pendingCount === 0) {
      setSteering(false);
      return;
    }
    if (!steering) return;
    const timeout = window.setTimeout(() => setSteering(false), 20_000);
    return () => window.clearTimeout(timeout);
  }, [busy, pendingCount, steering]);
  const fileInput = useRef<HTMLInputElement>(null);
  const modeBot = group ? undefined : bot;
  const { choice: approvalChoice, dialogs: approvalDialogs } = useThreadApproval(modeBot);
  const composerFiles = useComposerFiles({ draftId, attachments, allowImages: engineSupportsImages, onAttached: refocusInput });

  const hasContent = Boolean(effectiveText.trim()) || attachments.length > 0;
  const onCall = useOnCall();
  const media = useLiveMedia();
  const callTarget = group?.id ?? bot?.id;
  const calling = callTarget !== undefined && (onCall === callTarget || (isLiveCallRunning(media.phase) && media.botId === callTarget));
  const stoppable = busy || Boolean(!group && bot?.waitingForTeammates);
  const slot = slotColors(bot?.color, Boolean(group));
  // A one-to-one bot at work: Enter does the chosen follow-up and Ctrl/⌘ with it the other one. Rooms keep their own queue.
  const followUpFor = (alternate: boolean) => resolveFollowUp({ running: busy && !group && Boolean(bot), alternate, preferred: followUpDefault, canSteer }) ?? undefined;
  const steersNow = group ? canSteer : followUpFor(false) === "steer";
  const sendNames = sendLabels({ simple: !advanced, busy, canSteer: steersNow, name: busyName, sendLabel });
  const followUpMenu = followUpFor(false) && { choices: followUpChoices(followUpDefault, canSteer), name: busyName, sendKey: sendLabel, alternateKey: alternateSendLabel(sendKey) };
  const send = (followUp: FollowUp | undefined = followUpFor(false)) => {
    if (locked || attachmentPending) return;
    if (
      attachments.some((attachment) => attachment.kind === "image") &&
      !imageTargetsSupport(effectiveText, effectiveChannelMode)
    ) {
      dispatch({ type: "error", message: t("composer.error.noImages") });
      return;
    }
    const body = composeMessage(effectiveText, attachments);
    if (!body) return;
    stopDictation();
    const dataContext = dataContextFor(body, store.state().sidePanel === "computer" ? store.state().dataView : null, !group && bot ? { botId: bot.id, threadId } : undefined);
    const message = {
      text: body, sendId: randomUuid(), replyToId: replyTo?.id, threadId, mode: effectiveChannelMode, mentions: picks.ids(body),
    };
    const asked = effectiveChannelMode === "goal" ? undefined : replyTo?.card;
    if (answerableInWords(asked)) {
      const draft = { text: effectiveText, attachments };
      dispatch({ type: "decideRequest", threadId, requestId: asked.requestId, behavior: "answer", message: typedAnswer(asked, body), onError: () => restoreComposerDraft(draftId, draft) });
    } else if (group) {
      sendOrKeep(dispatch, draftId, { type: "sendGroup", groupId: group.id, ...message });
    } else if (bot) {
      const pointed = effectiveChannelMode === "goal" ? null : takePointedChips(threadId);
      sendOrKeep(dispatch, draftId, {
        type: "send", botId: bot.id, ...message, dataContext,
        ...(pointed ? { pointed } : {}), ...(followUp ? { followUp } : {}),
      });
    }
    setText("");
    setAttachments([]); picks.clear();
    onClearReply?.();
    setChannelMode("chat");
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (composerFiles.paste(e)) return;
    const pasted = e.clipboardData.getData("text/plain");
    if (!isLongPaste(pasted)) return;
    e.preventDefault();
    const start = e.currentTarget.selectionStart;
    const end = e.currentTarget.selectionEnd;
    if (start !== end) {
      setText(`${text.slice(0, start)}${text.slice(end)}`);
      setCaret(start);
    }
    setAttachments((prev) => [...prev, pasteAttachment(pasted)]);
  };

  const toggleGoal = () => {
    if (typedGoalText !== null) {
      const nextCaret = Math.max(0, caret - (text.length - typedGoalText.length));
      setText(typedGoalText);
      setCaret(nextCaret);
      setChannelMode("chat");
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.setSelectionRange(nextCaret, nextCaret);
      });
      return;
    }
    setChannelMode((current) => current === "goal" ? "chat" : "goal");
  };
  const goal = !group?.dm ? { on: effectiveChannelMode === "goal", onToggle: toggleGoal, solo: !group } : undefined;

  const toggleMic = () => {
    dictation.toggle();
    if (!onTouchScreen()) refocusInput();
  };
  const micShown = !locked && !busy && !recording && capabilities.dictation.available;
  useDictationShortcut({
    scope: shellRef,
    enabled: recording || (micShown && !blocking && onCall === null && !isLiveCallRunning(media.phase)),
    recording, toggle: toggleMic, stop: stopDictation,
  });

  const sendAction: RoundAction | null = locked || !(hasContent || (simpleDock && recording)) ? null : {
    kind: busy && !steersNow ? "wait" : "send",
    label: sendNames.label,
    title: followUpTitle(sendNames.title, followUpMenu),
    disabled: attachmentPending || !hasContent,
    onPress: (alternate) => send(followUpFor(alternate)),
  };
  const stopShown = (simpleDock ? stoppable : busy) && !locked;
  // Simple mode's round button is the call, Send while there is text, and Stop while the bot works.
  const roundAction: RoundAction | null = sendAction
    ?? (stopShown && !calling ? { kind: "stop", label: t("chat.stopTurn"), title: t("chat.stop"), onPress: interruptTurn } : null);
  const callButton = (look: { fill?: string; ink: string; inverse?: boolean }) => bot && !group ? <CallButton bot={bot} placement="composer" {...look} />
    : group && !advanced ? <GroupCallButton group={group} members={members ?? []} placement="composer" fill={look.fill} ink={look.ink} /> : null;

  const onShellMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const input = inputRef.current;
    if (e.button !== 0 || !input || input.disabled || !(e.target instanceof Element) || !e.target.matches("[data-composer-ground]")) return;
    e.preventDefault();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    setCaret(input.value.length);
  };

  return (
    <div className={cn("chat-gutter pointer-events-none relative", simpleDock ? "pb-4" : "pb-3")}>
      <div className="pointer-events-auto relative w-full">
        <SlashCommandMenu listRef={commandListRef} motion={commandMenu} commands={commandMenu.value ?? []} highlight={highlight}
          onPick={pickCommand} onHighlight={setHighlight} />
        <MentionMenu listRef={mentionListRef} motion={mentionMenu} choices={mentionMenu.value ?? []} highlight={highlight}
          everyoneCount={mentionEveryoneCount} onPick={pickMention} onHighlight={setHighlight} />
        {approval && (
          <div className={cn("mb-2 overflow-hidden rounded-4xl", ELEVATED_CARD)}>
            <PendingApprovalPanel
              key={approval.requestId}
              pending={approval}
              botName={approvalBot?.name} asker={approvalBot}
              count={approvals.length}
              index={0}
              locale={activeLocale()}
              actions={<PendingApprovalActions part="primary" pending={approval} threadId={threadId} bot={approvalBot} onCancelTurn={interruptTurn} />}
              more={<PendingApprovalActions part="more" pending={approval} threadId={threadId} bot={approvalBot} onCancelTurn={interruptTurn} />}
            />
          </div>
        )}
        {!group && <PointedChips threadId={threadId} />}{!group && bot && <SetupRequestChip bot={bot} threadId={threadId} />}
        <ComposerFileDrop within={shellRef} onDraggingChange={setDropping} onFiles={(files) => void composerFiles.attach(files)}
          onUnreadable={() => composerFiles.setNotice(t("attach.dropUnavailable"))} />
        {composerFiles.notice && (
          <div className="mb-2 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
            <span className="min-w-0 flex-1">{composerFiles.notice}</span>
            <IconButton size="sm" onClick={() => composerFiles.setNotice(null)} label={t("composer.failed.dismiss")} className="shrink-0 text-warning" icon={<X size={12} />} />
          </div>
        )}
        <QueuedComposerMessages
          items={queuedMessages}
          onSteer={canSteerQueued && (!group || roomSteers) ? steerQueued : undefined}
          steerInterrupts={!group && (!canSteer || queuedImagesNeedStop)}
          held={Boolean(group) && busy && !roomSteers}
          steerMode={group ? "next" : "all"}
          steering={steering}
          onCancel={(queueId) => {
            if (group) dispatch({ type: "cancelGroupQueued", groupId: group.id, threadId, queueId });
            else if (bot) dispatch({ type: "cancelQueued", botId: bot.id, threadId, queueId });
          }}
          onEdit={locked ? undefined : editQueued}
        />
        <div className="relative flow-root">
          {/* Plain canvas behind the composer and the strip below it, so the transcript ends at the composer
              with no fade. Simple mode starts it at the composer's top edge, Advanced at its middle. */}
          <div
            aria-hidden
            data-composer-backdrop
            className={cn("pointer-events-none absolute -inset-x-(--chat-gutter) bg-app", advanced ? "-bottom-3 top-1/2" : cn("top-0", simpleDock ? "-bottom-4" : "-bottom-3"))}
          />
        <div
          ref={shellRef}
          data-tour="composer"
          data-composer-ground
          data-multiline={tall ? "" : undefined}
          onMouseDown={onShellMouseDown}
          onPaste={(e) => { if (e.target !== inputRef.current) composerFiles.paste(e); }}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || !recording || e.defaultPrevented) return;
            e.preventDefault();
            dictation.cancel();
          }}
          className={cn(
            "@container/composer relative z-[1]",
            singleRow ? "flex items-end gap-2"
              : simpleDock ? cn("flex cursor-text flex-col justify-end", SIMPLE_COMPOSER, simplePillRadius(tall))
                : cn("cursor-text rounded-2xl px-2 py-1.5", ELEVATED_FLOAT),
            dropping && !singleRow && TAKING_DROP,
          )}
        >
        {singleRow && !locked && (
          <div className="flex shrink-0 items-center">
            <PhonePlus
              onAttach={() => fileInput.current?.click()}
              goal={goal}
              teach={canLearn ? teachTask : undefined}
              approval={approvalChoice && modeBot && { name: modeBot.name, choice: approvalChoice }}
              callBotId={bot && !group ? bot.id : undefined}
              place={modeBot && advanced ? {
                bot: modeBot,
                task: composerTask,
                disabled: Boolean(modeBot.busy),
                onPin: (surface) => dispatch({ type: "updateTask", botId: modeBot.id, threadId: modeBot.threadId, patch: { surface } }),
              } : undefined}
            />
          </div>
        )}
        <div ref={contentRef} data-composer-ground className={cn("min-w-0", singleRow ? cn("flex-1 rounded-4xl px-3 py-1.5", ELEVATED_FLOAT, dropping && TAKING_DROP) : simpleDock && "shrink-0")}>
        {dictation.speechError && <p role="status" className="px-1.5 pb-1.5 text-sm text-danger">{dictation.speechError}</p>}
        {replyTo && (
          <ComposerReplyStrip message={replyTo} fallbackName={bot?.name} onClear={onClearReply}
            onOpen={() => dispatch({ type: "focusMessage", threadId, messageId: replyTo.id })} />
        )}
        <ComposerAttachments
          items={attachments}
          onRemove={(id) => { removeAttachment(id); refocusInput(); }}
          onReorder={setAttachments}
          onChangeCitation={(citation: CitationAttachment) => setAttachments((current) => current.map((attachment) => attachment.id === citation.id ? citation : attachment))}
          onDisplayInChatBox={displayPasteInChatBox}
        />
        <div data-composer-ground data-composer-row className={cn("flex items-end", simpleDock ? "gap-x-1.5 gap-y-1" : "gap-1", !singleRow && !simpleDock && "@max-[30rem]/composer:flex-wrap", stacked && "flex-wrap")}>
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void composerFiles.attach(Array.from(e.target.files ?? []));
              // Reset so picking the same file again still fires onChange.
              e.target.value = "";
            }}
          />
          {!locked && !singleRow && (
            <div data-composer-ground className={cn("flex items-center gap-1", simpleDock ? "shrink-0" : "flex-wrap")}>
              {simpleDock && <ComposerPlusMenu onAttach={() => fileInput.current?.click()} goal={goal} teach={canLearn ? teachTask : undefined} />}
              {advanced && <IconButton
                onClick={() => fileInput.current?.click()}
                label={t("composer.attach")}
                className="rounded-full"
                icon={<Paperclip size={16} strokeWidth={1.75} absoluteStrokeWidth />}
              />}
              {advanced && canLearn && <TeachTaskButton onClick={teachTask} />}
              {/* Simple mode shows a mode's chip only while it is on, so a choice made in the + menu or the bot panel stays in view. */}
              {goal && (advanced || goal.on) && <GoalToggle {...goal} compact={simpleDock} />}
              {advanced && approvalChoice && <ApprovalModeSelector {...approvalChoice} />}
              {simpleDock && approvalChoice && profile && bot && approvalModeFor(bot) !== approvalModeFor(profile) && <ApprovalChip choice={approvalChoice} />}
              {modeBot && advanced && (
                <PlaceChip
                  bot={modeBot}
                  task={composerTask}
                  live={Boolean(modeBot.busy)}
                  disabled={Boolean(modeBot.busy)}
                  onPin={(surface) => dispatch({ type: "updateTask", botId: modeBot.id, threadId: modeBot.threadId, patch: { surface } })}
                />
              )}
            </div>
          )}
          <MentionTextarea
          wrapperClassName={cn(!singleRow && !simpleDock && "@max-[30rem]/composer:order-first @max-[30rem]/composer:basis-full", stacked && "order-first basis-full")}
          inputRef={inputRef}
          peers={group ? members ?? [] : bots.filter((member) => member.id !== bot?.id)}
          everyone={Boolean(group && !group.dm)}
          dir="auto"
          rows={1}
          value={text}
          onChange={(e) => {
            if (recording) stopDictation();
            dictation.dismissError();
            setText(e.target.value);
            setCaret(e.target.selectionStart ?? e.target.value.length);
            setDismissedAt(null);
            setDismissedSlashAt(null);
          }}
          onPaste={handlePaste}
          onKeyUp={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
          onClick={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
          onKeyDown={(e) => {
            // An input method's confirming Enter and arrows pick its own candidates, not a mention or command.
            if (imeComposing(e.nativeEvent)) return;
            if (commandPickerOpen) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const delta = e.key === "ArrowDown" ? 1 : -1;
                setHighlight((current) =>
                  (current + delta + commandCandidates.length) % commandCandidates.length,
                );
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pickCommand(commandCandidates[highlight]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setDismissedSlashAt(slash?.start ?? null);
                return;
              }
            }
            if (e.key === "Escape" && (noCommands || noMentions)) {
              e.preventDefault();
              if (noCommands) setDismissedSlashAt(slash?.start ?? null);
              if (noMentions) setDismissedAt(mention?.start ?? null);
              return;
            }
            if (mentionPickerOpen) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const delta = e.key === "ArrowDown" ? 1 : -1;
                setHighlight((h) => (h + delta + candidates.length) % candidates.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pickMention(candidates[highlight]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setDismissedAt(mention?.start ?? null);
                return;
              }
            }
            if (onClearReply && escapeCancelsReply(e.nativeEvent, { replying: Boolean(replyTo), recording })) {
              e.preventDefault();
              onClearReply();
              return;
            }
            if (e.key === "ArrowUp" && !hasContent && onEditLast) {
              e.preventDefault();
              onEditLast();
              return;
            }
            if (sendsMessage(e.nativeEvent, sendKey)) {
              e.preventDefault();
              if (
                (group ? roomSteers : canSteer) &&
                doubleEnterSteersQueue(steerAgainUntilRef.current, Date.now(), pendingCount, hasContent)
              ) {
                steerAgainUntilRef.current = 0;
                steerQueued();
                return;
              }
              send(followUpFor(alternateSend(e.nativeEvent, sendKey)));
            }
          }}
          // Not disabled during an upload: a disabled element drops keyboard focus for good. send() refuses while one
          // is pending.
          disabled={blocking || locked}
          aria-busy={bot?.awaitingThreadSnapshot || undefined}
          placeholder={composerPlaceholder({
            simple: !advanced, locked: setupLocked, approval: blocking, attaching: attachmentPending, listening: recording,
            replying: Boolean(replyTo), busy, canSteer: steersNow, queued: pendingCount > 0, busyName, sendLabel, group, members: members ?? [],
            jevOn: jevRoomRoutingOn(state.config), goal: channelMode === "goal", botName: bot?.name ?? "",
            aboutFile,
            setupHint: group ? null : setupRequestPlaceholder(bot, threadId),
          })}
          aria-label={t("composer.placeholder.bot", { name: group ? group.name : (bot?.name ?? "") })}
            className={cn(
              "block max-h-[9rem] w-full resize-none overflow-y-auto bg-transparent placeholder:text-ink-tertiary focus:outline-none",
              !simpleDock && "px-1 text-lg",
              !advanced && "text-ellipsis placeholder:truncate",
              simpleDock ? cn("min-h-7 py-1 text-lg leading-5", stacked ? "px-1.5" : "px-0.5") : "min-h-6 py-1 leading-6",
            )}
          />
          <div data-composer-ground data-composer-actions className={cn("flex items-center", simpleDock ? "gap-2" : "gap-1", !singleRow && !simpleDock && "@max-[30rem]/composer:ml-auto", stacked && "ml-auto")}>
          {stopShown && roundAction?.kind !== "stop" && simpleDock && (
            <button type="button" onClick={interruptTurn} aria-label={t("chat.stopTurn")} title={t("chat.stop")} data-composer-stop="beside"
              className={cn("flex shrink-0 items-center justify-center", SIMPLE_CONTROL)}>
              <Square size={10} className="fill-current" />
            </button>
          )}
          {stopShown && !simpleDock && (
            <button type="button" onClick={interruptTurn} aria-label={t("chat.stopTurn")} title={t("chat.stop")}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-fill-strong hover:text-ink">
              <Square size={14} className="fill-current" />
            </button>
          )}
          {recording && <ComposerRecordingPill heard={dictation.heard} onStop={toggleMic} />}
          {micShown && (
            <button
              type="button"
              onClick={toggleMic}
              aria-label={t("composer.dictation.start")}
              title={t("composer.dictation.hint", { key: dictationShortcutLabel() })}
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full",
                simpleDock ? SIMPLE_CONTROL : "size-8 text-ink-secondary hover:bg-fill-strong hover:text-ink",
              )}
            >
              <Mic size={16} strokeWidth={1.75} absoluteStrokeWidth className="[&_rect]:fill-current" />
            </button>
          )}
          {simpleDock ? (
            <>
              {(calling ? Boolean(roundAction) : roundAction?.kind === "stop") && callButton(QUIET_CALL)}
              {sendAction && followUpMenu && (
                <div data-composer-follow-up className="-me-2 flex shrink-0">
                  <FollowUpChooser menu={followUpMenu} compact disabled={attachmentPending} onChoose={send} />
                </div>
              )}
              <ComposerRoundSlot action={roundAction} look={slot.button} ink={slot.ink} call={callButton({ fill: slot.fill, ink: slot.ink })} />
            </>
          ) : (
            <>
              {callButton({ ink: slot.ink, inverse: singleRow, fill: group ? slot.fill : undefined })}
              {sendAction && (
                <div data-composer-follow-up={followUpMenu ? "" : undefined} className="flex shrink-0 items-center">
                  {followUpMenu && <FollowUpChooser menu={followUpMenu} compact={false} disabled={attachmentPending} onChoose={send} />}
                  <ComposerRoundButton action={sendAction} compact={false} look={slot.button} />
                </div>
              )}
            </>
          )}
          </div>
        </div>
        </div>
        </div>
        </div>
      </div>
      <div className="pointer-events-auto">
      {approvalDialogs}
      </div>
    </div>
  );
}
