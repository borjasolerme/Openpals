import type { ExternalRuntimeGrant } from "./external-runtime.ts";

// Identity, source thread, depth and route family come from this server-side record; caller fields are assertions, never authority.
export type InternalCapability = {
  botId: string;
  threadId: string;
  generation: string;
  depth: number;
  kind: "agents" | "connectors" | "computer" | "browser" | "hooks" | "phone" | "data" | "highlevel" | "device" | "signed-in";
  skillAuthoring: boolean;
  createdBots: number;
  createdRooms?: number;
  openedRoomThreads?: number;
  openedThreads: number;
  orphanExpiresAt: number;
  /** Set only by the harness at attach; null: mounted, and the first call creates or wakes the Boat. */
  boxId?: string | null;
  /** The computer the owner lends to this server that this turn works on. Set only by the harness at mount. */
  lentComputerId?: string;
  browserSession?: string;
  roomHandoffId?: string;
  attachedFiles?: number;
  /** attach_file may also deliver files saved outside the conversation's folders. Never on a hosted workspace. */
  deliversSavedFiles?: boolean;
  turnStartedAt?: number;
  roomPosts?: number;
  delegatedThisTurn?: Set<string>;
  externalRuntime?: ExternalRuntimeGrant;
  gmailDrafts?: Set<string>;
};
