import { useCallback, useEffect, useState } from "react";
import { sidecarGet, SystemInfo } from "../lib/sidecar";

export interface SystemInfoState {
  info: SystemInfo | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Fetches /system/info from the sidecar on mount.
 * Call `refresh()` to re-fetch with ?refresh=true (busts the GPU detection cache).
 */
export function useSystemInfo(): SystemInfoState {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInfo = useCallback(async (bustCache = false) => {
    setLoading(true);
    setError(null);
    try {
      const path = bustCache ? "/system/info?refresh=true" : "/system/info";
      const data = await sidecarGet<SystemInfo>(path);
      setInfo(data);
    } catch (err) {
      const message = (err instanceof Error && err.message) ? err.message : "Failed to fetch system info";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInfo(false);
  }, [fetchInfo]);

  const refresh = useCallback(() => {
    void fetchInfo(true);
  }, [fetchInfo]);

  return { info, loading, error, refresh };
}
