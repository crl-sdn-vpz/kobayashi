import type { AppState, ClientMessage, ServerMessage } from "@kobayashi/protocol";
import { useCallback, useEffect, useRef, useState } from "react";

export interface ServerConnection {
  state: AppState | null;
  /** performance.now() when `state` arrived; countdowns run from here. */
  receivedAt: number;
  connected: boolean;
  /** The server stopped on purpose (Claude exited): stop reconnecting. */
  shutdown: boolean;
  error: string | null;
  send: (message: ClientMessage) => void;
  onSpeak: (listener: (text: string) => void) => () => void;
}

const token = new URLSearchParams(location.search).get("t") ?? "";

/** The WebSocket to the local server: latest state, interviewer lines to speak, and a way to act. */
export function useServer(): ServerConnection {
  const [state, setState] = useState<AppState | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [connected, setConnected] = useState(false);
  const [shutdown, setShutdown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const speakListeners = useRef(new Set<(text: string) => void>());

  useEffect(() => {
    let closed = false;
    let retry = 500;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const ws = new WebSocket(`ws://${location.host}/ws?t=${encodeURIComponent(token)}`);
      socket.current = ws;
      ws.onopen = () => {
        retry = 500;
        setConnected(true);
      };
      ws.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        if (message.type === "state") {
          setState(message.state);
          setReceivedAt(performance.now());
        } else if (message.type === "speak") {
          for (const listener of speakListeners.current) listener(message.text);
        } else if (message.type === "shutdown") {
          closed = true;
          setShutdown(true);
        } else {
          setError(message.message);
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (closed) return;
        timer = setTimeout(open, retry);
        retry = Math.min(retry * 2, 5000);
      };
    };
    open();
    return () => {
      closed = true;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, []);

  const send = useCallback((message: ClientMessage) => {
    setError(null);
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
    else setError("Not connected to Kobayashi. Is Claude Code still running?");
  }, []);

  const onSpeak = useCallback((listener: (text: string) => void) => {
    speakListeners.current.add(listener);
    return () => {
      speakListeners.current.delete(listener);
    };
  }, []);

  return { state, receivedAt, connected, shutdown, error, send, onSpeak };
}
