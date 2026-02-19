import { useCallback, useEffect, useRef, useState } from "react";
import { SIDECAR_URL } from "../lib/sidecar";

// Maximum time between SSE events before we mark the sidecar as disconnected.
// The sidecar sends an event every ~2 seconds; 6s = 3× interval.
const STALE_THRESHOLD_MS = 6_000;

// Reconnection parameters
const RECONNECT_DELAY_MS = 3_000;
const MAX_RETRIES = 5;

export interface SidecarHealthState {
  connected: boolean;
  lastPing: number | null;
  uptime: number | null;
  error: string | null;
  /** Force-close the SSE connection and reconnect. Call after restart_sidecar. */
  reconnect: () => void;
}

/**
 * Connects to the sidecar SSE health stream and returns live health state.
 * Handles reconnection automatically (up to MAX_RETRIES).
 * Marks disconnected if no event is received within STALE_THRESHOLD_MS.
 *
 * Exposes `reconnect()` for external callers (e.g. restart button) to force
 * a fresh SSE connection — resets the retry counter so auto-reconnect works again.
 */
export function useSidecarHealth(): SidecarHealthState {
  const [state, setState] = useState<Omit<SidecarHealthState, "reconnect">>({
    connected: false,
    lastPing: null,
    uptime: null,
    error: null,
  });

  const retriesRef = useRef(0);
  const esRef = useRef<EventSource | null>(null);
  const stalenessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const connectRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    isMountedRef.current = true;

    function clearStalenessTimer() {
      if (stalenessTimerRef.current !== null) {
        clearTimeout(stalenessTimerRef.current);
        stalenessTimerRef.current = null;
      }
    }

    function armStalenessTimer() {
      clearStalenessTimer();
      stalenessTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setState((prev) => ({ ...prev, connected: false, error: "Health stream stale — no event in 6 seconds" }));
        }
      }, STALE_THRESHOLD_MS);
    }

    function connect() {
      if (!isMountedRef.current) return;

      const es = new EventSource(`${SIDECAR_URL}/health/stream`);
      esRef.current = es;

      // Arm staleness check immediately — if connection never fires an event
      armStalenessTimer();

      es.addEventListener("health", (event) => {
        if (!isMountedRef.current) return;
        retriesRef.current = 0; // reset retry counter on success
        armStalenessTimer();

        let lastPing: number | null = null;
        let uptime: number | null = null;
        try {
          const parsed = JSON.parse(event.data) as { timestamp?: number; uptime?: number };
          lastPing = parsed.timestamp ?? Date.now() / 1000;
          uptime = parsed.uptime ?? null;
        } catch {
          lastPing = Date.now() / 1000;
        }

        setState({ connected: true, lastPing, uptime, error: null });
      });

      es.onerror = () => {
        if (!isMountedRef.current) return;
        es.close();
        clearStalenessTimer();
        setState((prev) => ({
          ...prev,
          connected: false,
          error: "SSE connection lost",
        }));

        if (retriesRef.current < MAX_RETRIES) {
          retriesRef.current += 1;
          reconnectTimerRef.current = setTimeout(connect, RECONNECT_DELAY_MS);
        } else {
          setState((prev) => ({
            ...prev,
            error: `Sidecar unreachable after ${MAX_RETRIES} retries`,
          }));
        }
      };
    }

    connectRef.current = connect;
    connect();

    return () => {
      isMountedRef.current = false;
      clearStalenessTimer();
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, []);

  const reconnect = useCallback(() => {
    // Tear down current connection
    if (reconnectTimerRef.current !== null) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }
    // Reset retry counter so auto-reconnect has fresh budget
    retriesRef.current = 0;
    setState({ connected: false, lastPing: null, uptime: null, error: "Reconnecting…" });
    // Reconnect after a short delay (sidecar needs time to start)
    reconnectTimerRef.current = setTimeout(() => {
      connectRef.current?.();
    }, 1_000);
  }, []);

  return { ...state, reconnect };
}
