import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useSidecarHealth } from "../hooks/useSidecarHealth";
import { useSystemInfo } from "../hooks/useSystemInfo";
import { SIDECAR_URL, PingResponse, sidecarGet } from "../lib/sidecar";

// ---------------------------------------------------------------------------
// Helper utilities
// ---------------------------------------------------------------------------

function formatMb(mb: number | null | undefined): string {
  if (mb == null) return "—";
  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
}

function formatUptime(seconds: number | null): string {
  if (seconds == null) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ---------------------------------------------------------------------------
// Card container
// ---------------------------------------------------------------------------

function Card({
  title,
  icon,
  badge,
  children,
}: {
  title: string;
  icon: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 flex flex-col gap-3">
      <div className="flex items-center gap-2 text-gray-400 text-sm font-medium">
        <span className="text-base">{icon}</span>
        <span className="uppercase tracking-wider">{title}</span>
        {badge && <span className="ml-auto">{badge}</span>}
      </div>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-baseline gap-4">
      <span className="text-gray-500 text-xs shrink-0">{label}</span>
      <span className="text-gray-200 text-xs font-mono text-right truncate">{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Card 1 — Sidecar Status
// ---------------------------------------------------------------------------

function SidecarCard({
  health,
  onRestart,
}: {
  health: ReturnType<typeof useSidecarHealth>;
  onRestart: () => void;
}) {
  const indicator = health.connected ? (
    <span className="flex items-center gap-1.5 text-emerald-400 text-xs font-medium">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
      </span>
      Connected
    </span>
  ) : (
    <span className="flex items-center gap-1.5 text-red-400 text-xs font-medium">
      <span className="h-2 w-2 rounded-full bg-red-500 inline-flex" />
      Disconnected
    </span>
  );

  return (
    <Card title="Sidecar" icon="⚡" badge={indicator}>
      <Row label="Status" value={health.connected ? "Healthy" : health.error ?? "Offline"} />
      <Row label="Uptime" value={formatUptime(health.uptime)} />
      <Row label="Port" value="8765" />
      <Row label="Last ping" value={health.lastPing ? new Date(health.lastPing * 1000).toLocaleTimeString() : "—"} />
      <button
        onClick={onRestart}
        className="mt-1 w-full text-xs py-1.5 px-3 rounded-lg border border-gray-700 text-gray-400 hover:text-white hover:border-gray-500 transition-colors"
      >
        Restart Sidecar
      </button>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Card 2 — GPU / Compute
// ---------------------------------------------------------------------------

function GpuCard({ device, gpu, providers }: {
  device: string | undefined;
  gpu: { name: string; vram_mb: number | null; cuda_version: string | null; driver_version: string | null } | null | undefined;
  providers: string[] | undefined;
}) {
  const deviceBadge = device === "cuda"
    ? <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-900 text-emerald-300 font-mono">CUDA</span>
    : device === "mps"
      ? <span className="text-xs px-2 py-0.5 rounded-full bg-blue-900 text-blue-300 font-mono">MPS</span>
      : <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-400 font-mono">CPU Mode</span>;

  return (
    <Card title="GPU / Compute" icon="🎮" badge={deviceBadge}>
      {device === "cuda" && gpu ? (
        <>
          <Row label="GPU" value={gpu.name} />
          <Row label="VRAM" value={formatMb(gpu.vram_mb)} />
          <Row label="CUDA" value={gpu.cuda_version ?? "—"} />
          <Row label="Driver" value={gpu.driver_version ?? "—"} />
        </>
      ) : device === "mps" ? (
        <>
          <Row label="GPU" value="Apple Silicon" />
          <Row label="Memory" value="Unified" />
        </>
      ) : (
        <p className="text-gray-500 text-xs">No discrete GPU detected. Running in CPU mode — inference will be slower.</p>
      )}
      {providers && providers.length > 0 && (
        <Row label="ONNX providers" value={providers.join(", ")} />
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Card 3 — System
// ---------------------------------------------------------------------------

function SystemCard({ info }: { info: ReturnType<typeof useSystemInfo>["info"] }) {
  if (!info) {
    return (
      <Card title="System" icon="🖥">
        <p className="text-gray-500 text-xs">Loading hardware info…</p>
      </Card>
    );
  }
  return (
    <Card title="System" icon="🖥">
      <Row label="CPU" value={info.cpu.model} />
      <Row label="Cores / Threads" value={`${info.cpu.cores} / ${info.cpu.threads}`} />
      <Row label="RAM" value={formatMb(info.ram_mb)} />
      <Row label="Python" value={info.python_version} />
      <Row label="PyTorch" value={info.torch_version} />
      <Row label="ONNX Runtime" value={info.onnxruntime_version} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Card 4 — Database
// ---------------------------------------------------------------------------

interface DbStatus {
  connected: boolean;
  path: string;
  migration_version: string;
}

function DatabaseCard() {
  const [dbStatus, setDbStatus] = useState<DbStatus | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  const fetchDb = useCallback(async () => {
    try {
      const status = await invoke<DbStatus>("get_db_status");
      setDbStatus(status);
    } catch (err) {
      setDbError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // Fetch on mount
  useEffect(() => { void fetchDb(); }, [fetchDb]);

  const indicator = dbStatus?.connected ? (
    <span className="text-xs text-emerald-400 font-medium">Connected</span>
  ) : (
    <span className="text-xs text-red-400 font-medium">Error</span>
  );

  return (
    <Card title="Database" icon="🗄" badge={indicator}>
      {dbError ? (
        <p className="text-red-400 text-xs font-mono">{dbError}</p>
      ) : dbStatus ? (
        <>
          <Row label="Status" value={dbStatus.connected ? "Connected" : "Error"} />
          <Row label="Path" value={dbStatus.path || "—"} />
          <Row label="Migration" value={dbStatus.migration_version || "—"} />
        </>
      ) : (
        <p className="text-gray-500 text-xs">Loading database status…</p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Card 5 — IPC Ping
// ---------------------------------------------------------------------------

function IpcPingCard() {
  const [pingResult, setPingResult] = useState<{ ms: number; data: PingResponse } | null>(null);
  const [pinging, setPinging] = useState(false);
  const [pingError, setPingError] = useState<string | null>(null);

  const sendPing = async () => {
    setPinging(true);
    setPingError(null);
    const t0 = performance.now();
    try {
      const data = await sidecarGet<PingResponse>("/system/ping");
      const ms = Math.round(performance.now() - t0);
      setPingResult({ ms, data });
    } catch (err) {
      setPingError(err instanceof Error ? err.message : "Ping failed");
    } finally {
      setPinging(false);
    }
  };

  return (
    <Card title="IPC Test" icon="🔁">
      <p className="text-gray-500 text-xs">
        End-to-end round-trip: React → HTTP → Python sidecar → response
      </p>
      <button
        onClick={() => void sendPing()}
        disabled={pinging}
        className="w-full text-sm py-2 px-4 rounded-lg bg-indigo-700 hover:bg-indigo-600 disabled:bg-gray-800 text-white disabled:text-gray-500 transition-colors font-medium"
      >
        {pinging ? "Pinging…" : "Send Ping"}
      </button>
      {pingResult && (
        <div className="space-y-1">
          <Row label="Round-trip" value={`${pingResult.ms} ms`} />
          <Row label="Pong" value={String(pingResult.data.pong)} />
          <Row label="Timestamp" value={new Date(pingResult.data.timestamp * 1000).toISOString()} />
        </div>
      )}
      {pingError && <p className="text-red-400 text-xs font-mono">{pingError}</p>}
      <p className="text-gray-600 text-xs">Endpoint: {SIDECAR_URL}/system/ping</p>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

interface StatusDashboardProps {
  health: ReturnType<typeof useSidecarHealth>;
}

export function StatusDashboard({ health }: StatusDashboardProps) {
  const { info, loading: infoLoading, error: infoError, refresh } = useSystemInfo();

  const handleRestart = async () => {
    try {
      await invoke("restart_sidecar");
      // Force the SSE health stream to reconnect to the new sidecar process
      health.reconnect();
    } catch (err) {
      console.error("restart_sidecar failed:", err);
      // Still try to reconnect — the old sidecar may have died
      health.reconnect();
    }
  };

  return (
    <div className="flex flex-col h-full overflow-auto">
      {/* Header */}
      <div className="flex items-baseline justify-between px-6 pt-6 pb-4 border-b border-gray-800">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white">VisionForge</h1>
            <span className="text-xs text-gray-500 font-mono bg-gray-900 px-2 py-0.5 rounded-full border border-gray-800">
              v0.1.0-alpha
            </span>
          </div>
          <p className="text-gray-500 text-sm mt-0.5">System Status</p>
        </div>
        <button
          onClick={refresh}
          className="text-xs py-1.5 px-3 rounded-lg border border-gray-700 text-gray-400 hover:text-white hover:border-gray-500 transition-colors"
        >
          ↻ Refresh
        </button>
      </div>

      {/* Info error banner */}
      {infoError && (
        <div className="mx-6 mt-4 p-3 rounded-lg bg-red-950 border border-red-800 text-red-300 text-xs font-mono">
          Sidecar unreachable: {infoError}
        </div>
      )}

      {/* Cards grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-6">
        <SidecarCard health={health} onRestart={() => void handleRestart()} />
        <GpuCard
          device={info?.device}
          gpu={info?.gpu}
          providers={info?.onnxruntime_providers}
        />
        <SystemCard info={info} />
        <DatabaseCard />
        <IpcPingCard />
        {/* Loading overlay for system info */}
        {infoLoading && !info && (
          <div className="lg:col-span-2 flex justify-center py-4">
            <p className="text-gray-600 text-sm animate-pulse">Loading system info…</p>
          </div>
        )}
      </div>
    </div>
  );
}
