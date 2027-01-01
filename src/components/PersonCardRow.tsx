import type { ReactNode } from "react";
import type { BotColor } from "@/lib/mascot";
import type { Message } from "@/state/store-types";
import { ComputerRequestCard } from "./ComputerRequestCard";
import { ConnectorCard } from "./ConnectorCard";
import { EmailDraftCard } from "./EmailDraftCard";
import { MessageBoundary } from "./MessageBoundary";
import { SecretRequestCard } from "./SecretRequestCard";
import { SignInRequestCard } from "./SignInRequestCard";

/** A card a bot left for the person to act on (a secret, a sign-in, a connection, an email draft), or null for any other row. */
export function personCardRow({ message, botId, botName, color, threadId }: {
  message: Message; botId: string; botName: string; color: BotColor | undefined; threadId: string;
}): ReactNode {
  switch (message.kind) {
    case "secret":
      return message.secret ? <SecretRequestCard botId={botId} color={color} threadId={threadId} message={message} /> : null;
    case "signin":
      return message.signIn ? <SignInRequestCard botId={botId} botName={botName} color={color} threadId={threadId} message={message} /> : null;
    case "connector":
      if (message.connector?.source === "computer") return <ComputerRequestCard botId={botId} botName={botName} color={color} threadId={threadId} message={message} />;
      return message.connector ? <ConnectorCard botId={botId} color={color} threadId={threadId} message={message} /> : null;
    case "draft":
      return message.emailDraft ? (
        <MessageBoundary fallbackText={message.text ?? ""}>
          <EmailDraftCard threadId={threadId} message={message} color={color} />
        </MessageBoundary>
      ) : null;
    default:
      return null;
  }
}
