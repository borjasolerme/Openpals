/** The conversation behind the open file, whose composer takes its comments. */
export interface StageConversation { ownerType: "bot" | "group"; ownerId: string; draftId: string }
