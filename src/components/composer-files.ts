import { useState, type ClipboardEvent } from "react";

import {
  clipboardFilesToAttach,
  clipboardHasImages,
  clipboardImageFiles,
  imageBytesLeft,
  imageSlotsLeft,
  imagesThatFit,
  intakeFiles,
  type Attachment,
} from "@/lib/composer-attachments";
import { appendDraftAttachments, changeDraftAttachmentPending } from "@/lib/drafts";
import { uploadDraftImage } from "@/lib/draft-images";
import { t } from "@/lib/i18n";
import { useStoreDispatch } from "@/state/store-select";
import { pathForFile } from "./ComposerAttachments";

/** Puts files on a draft, whether they were picked, dropped or pasted. `notice` says what could not be attached. */
export function useComposerFiles({ draftId, attachments, allowImages, onAttached }: {
  draftId: string;
  attachments: Attachment[];
  allowImages: boolean;
  onAttached: () => void;
}) {
  const dispatch = useStoreDispatch();
  const [notice, setNotice] = useState<string | null>(null);
  const uploadImage = (file: File) => uploadDraftImage(draftId, file);

  const attach = async (files: File[]) => {
    if (!files.length) return;
    changeDraftAttachmentPending(draftId, true);
    try {
      const taken = await intakeFiles(files, {
        allowImages,
        getPath: pathForFile,
        uploadImage,
        imageSlots: imageSlotsLeft(attachments),
        imageBytes: imageBytesLeft(attachments),
      });
      if (taken.attachments.length) appendDraftAttachments(draftId, taken.attachments);
      if (taken.notice) setNotice(taken.notice);
    } finally {
      changeDraftAttachmentPending(draftId, false);
    }
    onAttached();
  };

  const attachImages = async (images: File[]) => {
    changeDraftAttachmentPending(draftId, true);
    try {
      for (const result of await Promise.allSettled(images.map(uploadImage))) {
        if (result.status === "fulfilled") continue;
        dispatch({ type: "error", message: result.reason instanceof Error ? result.reason.message : "image upload failed" });
      }
    } finally {
      changeDraftAttachmentPending(draftId, false);
    }
  };

  /** Takes a paste that carries files or images, and says whether it did. */
  const paste = (event: ClipboardEvent): boolean => {
    const files = clipboardFilesToAttach(event.clipboardData);
    const images = clipboardImageFiles(event.clipboardData);
    if (!files.length && !images.length && !clipboardHasImages(event.clipboardData)) return false;
    event.preventDefault();
    if (files.length) void attach(files);
    else if (!allowImages) dispatch({ type: "error", message: t("composer.error.noImages") });
    else if (!images.length) dispatch({ type: "error", message: t("composer.error.clipboardImage") });
    else void attachImages(imagesThatFit(images, imageSlotsLeft(attachments), setNotice, imageBytesLeft(attachments)));
    return true;
  };

  return { notice, setNotice, attach, paste };
}
