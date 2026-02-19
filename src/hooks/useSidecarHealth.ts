import { useEffect, useRef, useState } from "react";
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
}

/**
 * Connects to the sidecar SSE health stream and returns live health state.
 * Handles reconnection automatically (up to MAX_RETRIES).
 * Marks disconnected if no event is received within STALE_THRESHOLD_MS.
 */
export function useSidecarHealth(): SidecarHealthState {
  const [state, setState] = useState<SidecarHealthState>({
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

  return state;
}
