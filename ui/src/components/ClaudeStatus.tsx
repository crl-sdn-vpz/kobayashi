import type { AppState, ClientMessage } from "@kobayashi/protocol";
import { strings } from "../strings.ts";

/** Whether Claude is using tokens, how many turns it took, and ending the whole Kobayashi run. */
export function ClaudeStatus({
  state,
  connected,
  send,
  canEnd,
}: {
  state: AppState | null;
  connected: boolean;
  send: (message: ClientMessage) => void;
  canEnd: boolean;
}) {
  const modelState = connected ? (state?.modelState ?? "working") : "offline";
  return (
    <div className="row status-area">
      <span className="status" data-state={modelState} role="status">
        <span className="dot" aria-hidden="true" />
        {strings.connection[modelState]}
      </span>
      {state && (
        <span className="turns" title={strings.connection.turnsHelp}>
          {strings.connection.turns(state.claudeTurns)} ⓘ
        </span>
      )}
      {canEnd && connected && state?.modelState !== "stopped" && (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            const confirmText = state?.appMode
              ? strings.connection.endAppConfirm
              : strings.connection.endSessionConfirm;
            if (window.confirm(confirmText)) send({ type: "end_session" });
          }}
        >
          {strings.connection.endSession}
        </button>
      )}
    </div>
  );
}
