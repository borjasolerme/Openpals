// A saved suggestion to add a helper-model key, in the person's own language. Add key opens Settings on this device;
// nothing is sent to the server.
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import type { Message } from "@/state/store-types";
import { ASK_PRIMARY_BUTTON } from "./AskCard";

export function HelperKeySuggestion({ message }: { message: Message }) {
  const { dispatch } = useStore();
  const declined = message.setupSuggestion?.answer === "notNow";
  return (
    <div data-setup-suggestion="helperKey" className="max-w-150 text-lg leading-relaxed text-ink">
      <p dir="auto">{t("chat.helperSuggestion.text")}</p>
      {declined ? (
        <p dir="auto" className="mt-1 text-base text-ink-secondary">{t("chat.helperSuggestion.declined")}</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="helper-suggestion-add"
            onClick={() => dispatch({ type: "toggleAppSettings", open: true, section: "decisionModel" })}
            className={ASK_PRIMARY_BUTTON}
          >
            {t("chat.helperSuggestion.addKey")}
          </button>
        </div>
      )}
    </div>
  );
}
