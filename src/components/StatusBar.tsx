import { useSidecarHealth } from "../hooks/useSidecarHealth";
import { useSystemInfo } from "../hooks/useSystemInfo";

interface StatusBarProps {
  health: ReturnType<typeof useSidecarHealth>;
}

/**
 * Persistent bottom bar — ~32px tall.
 * Left: GPU/CPU badge. Center: sidecar connection. Right: Ctrl+Shift+D hint.
 */
export function StatusBar({ health }: StatusBarProps) {
  const { info } = useSystemInfo();

  const gpuBadge = () => {
    if (!info) {
      return (
        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-500 font-mono">
          Detecting…
        </span>
      );
    }
    if (info.device === "cuda" && info.gpu) {
      return (
        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-900/60 text-emerald-400 font-mono border border-emerald-800/50">
          CUDA: {info.gpu.name}
        </span>
      );
    }
    if (info.device === "mps") {
      return (
        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-900/60 text-blue-400 font-mono border border-blue-800/50">
          MPS: Apple Silicon
        </span>
      );
    }
    return (
      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800/60 text-gray-400 font-mono border border-gray-700/50">
        CPU Mode
      </span>
    );
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 h-8 bg-gray-900 border-t border-gray-800 flex items-center px-4 z-40">
      {/* Left — GPU badge */}
      <div className="flex-1 flex items-center">
        {gpuBadge()}
      </div>

      {/* Center — sidecar status */}
      <div className="flex items-center gap-1.5">
        {health.connected ? (
          <>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs text-gray-400">Sidecar Connected</span>
          </>
        ) : (
          <>
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
            <span className="text-xs text-gray-500">Sidecar Disconnected</span>
          </>
        )}
      </div>

      {/* Right — keyboard hint */}
      <div className="flex-1 flex items-center justify-end">
        <span className="text-xs text-gray-700 font-mono">Ctrl+Shift+D</span>
      </div>
    </div>
  );
}
