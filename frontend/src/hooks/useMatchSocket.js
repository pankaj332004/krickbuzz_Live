// WebSocket hook (/ws?matchId=<id>&since=<lastSeq>) with jittered exponential backoff
import { useCallback, useEffect, useRef, useState } from "react";

const WS_BASE = (import.meta.env.VITE_WS_BASE_URL || "ws://localhost:4000").replace(/\/$/, "");
const MAX_BACKOFF_MS = 15000;

export function useMatchSocket({
  matchId,
  enabled = true,
  initialLastSeq = 0,
  onEvent,
}) {
  const [connectionState, setConnectionState] = useState("connecting"); // connecting | live | reconnecting | offline
  const [lastSeq, setLastSeq] = useState(initialLastSeq);

  const lastSeqRef = useRef(initialLastSeq);
  const onEventRef = useRef(onEvent);
  const attemptRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const unmountedRef = useRef(false);
  const socketRef = useRef(null);

  onEventRef.current = onEvent;

  useEffect(() => {
    if (initialLastSeq > lastSeqRef.current) {
      lastSeqRef.current = initialLastSeq;
      setLastSeq(initialLastSeq);
    }
  }, [initialLastSeq]);

  useEffect(() => {
    if (!enabled || !matchId) {
      setConnectionState("offline");
      return undefined;
    }

    unmountedRef.current = false;
    let activeSocket = null;

    function clearReconnectTimer() {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    }

    function connect(isReconnect = false) {
      if (unmountedRef.current) return;
      setConnectionState(isReconnect ? "reconnecting" : "connecting");

      const since = lastSeqRef.current > 0 ? `&since=${lastSeqRef.current}` : "";
      const url = `${WS_BASE}/ws?matchId=${encodeURIComponent(matchId)}${since}`;

      const ws = new WebSocket(url);
      activeSocket = ws;
      socketRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setConnectionState("live");
      };

      ws.onmessage = (messageEvent) => {
        let payload;
        try {
          payload = JSON.parse(messageEvent.data);
        } catch {
          return;
        }

        if (payload?.type === "ball" && Number.isInteger(payload.seq)) {
          if (payload.seq > lastSeqRef.current) {
            lastSeqRef.current = payload.seq;
            setLastSeq(payload.seq);
          }
        }

        if (onEventRef.current) {
          onEventRef.current(payload);
        }
      };

      ws.onerror = () => {
        // Error is followed by onclose which schedules reconnect
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        setConnectionState("reconnecting");

        attemptRef.current += 1;
        const baseDelay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (attemptRef.current - 1));
        const jitter = Math.floor(Math.random() * 400);
        clearReconnectTimer();
        reconnectTimerRef.current = setTimeout(() => connect(true), baseDelay + jitter);
      };
    }

    connect(false);

    const handleOnline = () => {
      if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) {
        attemptRef.current = 0;
        clearReconnectTimer();
        connect(true);
      }
    };
    const handleOffline = () => setConnectionState("offline");

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      unmountedRef.current = true;
      clearReconnectTimer();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (activeSocket) {
        activeSocket.onclose = null;
        activeSocket.close();
      }
      socketRef.current = null;
    };
  }, [matchId, enabled]);

  const sendReaction = useCallback((emoji) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "reaction", emoji }));
    }
  }, []);

  return { connectionState, lastSeq, sendReaction };
}
