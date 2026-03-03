// Sidecar API client — HTTP wrappers for the Python FastAPI sidecar on port 8765

export const SIDECAR_URL = "http://127.0.0.1:8765";

// ---------------------------------------------------------------------------
// API response types
// ---------------------------------------------------------------------------

export interface HealthResponse {
  status: string;
  timestamp: number;
}

export interface SystemInfo {
  device: "cuda" | "mps" | "cpu";
  gpu: {
    name: string;
    vram_mb: number | null;
    cuda_version: string | null;
    driver_version: string | null;
  } | null;
  cpu: {
    model: string;
    cores: number;
    threads: number;
  };
  ram_mb: number;
  python_version: string;
  torch_version: string;
  onnxruntime_version: string;
  onnxruntime_providers: string[];
}

export interface PingResponse {
  pong: boolean;
  timestamp: number;
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

/**
 * Low-level fetch wrapper that prepends SIDECAR_URL.
 * Throws on non-ok HTTP responses.
 */
export async function sidecarFetch(
  path: string,
  options?: RequestInit,
): Promise<Response> {
  const url = `${SIDECAR_URL}${path}`;
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`Sidecar HTTP ${response.status}: ${response.statusText} (${path})`);
  }
  return response;
}

/**
 * Convenience wrapper — fetch JSON from sidecar and parse into T.
 */
export async function sidecarGet<T>(path: string): Promise<T> {
  const response = await sidecarFetch(path);
  return response.json() as Promise<T>;
}

/**
 * POST JSON to sidecar and parse the response into T.
 */
export async function sidecarPost<T>(path: string, body: unknown): Promise<T> {
  const response = await sidecarFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return response.json() as Promise<T>;
}
