// Release (r) and written (w) hashes per part. The value shapes are frozen: change nothing here without a new stamp version.

export interface PartPair { r: string; w: string }

const AGENT_PARTS = ["name", "title", "description", "soul", "look", "playbooks", "skills", "connections", "approval"] as const;
export type AgentPart = typeof AGENT_PARTS[number];
const ROOM_PARTS = ["name", "bulletin", "members", "defaultResponder"] as const;
export type RoomPart = typeof ROOM_PARTS[number];
export const ROUTINE_PARTS = ["name", "prompt", "schedule", "target"] as const;
export type RoutinePart = typeof ROUTINE_PARTS[number];

