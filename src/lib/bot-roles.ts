import { CLASSIC_ROLE_IDS, readyBot, type ReadyBot } from "./ready-bots";

export type BotRole = Pick<ReadyBot, "id" | "name" | "title" | "description" | "soul" | "apps">;

export const BOT_ROLES: BotRole[] = CLASSIC_ROLE_IDS.map((id) => readyBot(id)!);

export function botRole(id: string): BotRole | undefined {
  return BOT_ROLES.find((role) => role.id === id);
}

export function roleProfilePatch(role: BotRole): {
  name: string;
  title: string;
  description: string;
  soul: string;
} {
  return {
    name: role.name,
    title: role.title,
    description: role.description,
    soul: role.soul,
  };
}
