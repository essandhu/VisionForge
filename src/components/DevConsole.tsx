import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type LogSource = "stdout" | "stderr" | "error" | "ipc" | "system";

interface LogEntry {
  id: number;
  timestamp: Date;
  source: LogSource;
  message: string;
}

type FilterMode = "all" | LogSource;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let _entryId = 0;
function makeEntry(source: LogSource, message: string): LogEntry {
  return { id: ++_entryId, timestamp: new Date(), source, message };
}

function formatTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

const SOURCE_COLORS: Record<LogSource, string> = {
  stdout: "text-gray-400",
  stderr: "text-yellow-400",
  error: "text-red-400",
  ipc: "text-blue-400",
  system: "text-purple-400",
};

const SOURCE_LABELS: Record<LogSource, string> = {
  stdout: "STDOUT",
  stderr: "STDERR",
  error: "ERROR",
  ipc: "IPC",
  system: "SYSTEM",
};

const MAX_ENTRIES = 500;

// ---------------------------------------------------------------------------
// DevConsole component
// ---------------------------------------------------------------------------

interface DevConsoleProps {
  open: boolean;
  onClose: () => void;
}

export function DevConsole({ open, onClose }: DevConsoleProps) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [autoScroll, setAutoScroll] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Append an entry (capped at MAX_ENTRIES)
  const addEntry = useCallback((source: LogSource, message: string) => {
    const entry = makeEntry(source, message);
    setEntries((prev) => {
      const next = [...prev, entry];
      return next.length > MAX_ENTRIES ? next.slice(next.length - MAX_ENTRIES) : next;
    });
  }, []);

  // Subscribe to Tauri sidecar events (always, even when closed — so we collect history)
  useEffect(() => {
    const unlisten: Array<() => void> = [];

    void listen<string>("sidecar-stdout", (event) => {
      addEntry("stdout", event.payload);
    }).then((fn) => unlisten.push(fn));

    void listen<string>("sidecar-stderr", (event) => {
      addEntry("stderr", event.payload);
    }).then((fn) => unlisten.push(fn));

    void listen<string>("sidecar-error", (event) => {
      addEntry("error", event.payload);
    }).then((fn) => unlisten.push(fn));

    void listen<string>("sidecar-terminated", (event) => {
      addEntry("system", `Sidecar terminated: ${event.payload}`);
    }).then((fn) => unlisten.push(fn));

    // Log startup
    addEntry("system", "DevConsole initialized — press Ctrl+Shift+D to toggle");

    return () => unlisten.forEach((fn) => fn());
  }, [addEntry]);

  // Auto-scroll to bottom when new entries arrive
  useEffect(() => {
    if (autoScroll && open && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [entries, autoScroll, open]);

  // Handle scroll to detect if user scrolled up (disables auto-scroll)
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setAutoScroll(atBottom);
  }, []);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    setAutoScroll(true);
  }, []);

  const clearLog = useCallback(() => {
    setEntries([]);
  }, []);

  const filteredEntries = filter === "all"
    ? entries
    : entries.filter((e) => e.source === filter);

  const filterButtons: { mode: FilterMode; label: string }[] = [
    { mode: "all", label: "All" },
    { mode: "stdout", label: "Stdout" },
    { mode: "stderr", label: "Stderr" },
    { mode: "error", label: "Errors" },
    { mode: "ipc", label: "IPC" },
  ];

  return (
    <div
      className={[
        "fixed bottom-8 left-0 right-0 z-30",
        "bg-gray-950 border-t border-gray-800",
        "flex flex-col",
        "transition-all duration-300 ease-in-out",
        open ? "h-72 opacity-100" : "h-0 opacity-0 pointer-events-none overflow-hidden",
      ].join(" ")}
    >
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-800 shrink-0">
        {/* Filter buttons */}
        <div className="flex gap-1">
          {filterButtons.map(({ mode, label }) => (
            <button
              key={mode}
              onClick={() => setFilter(mode)}
              className={[
                "text-xs px-2 py-0.5 rounded font-mono transition-colors",
                filter === mode
                  ? "bg-gray-700 text-white"
                  : "text-gray-500 hover:text-gray-300",
              ].join(" ")}
            >
              {label}
            </button>
          ))}
        </div>

        <span className="flex-1" />

        {/* Entry count */}
        <span className="text-xs text-gray-600 font-mono">
          {filteredEntries.length} entries
        </span>

        {/* Clear */}
        <button
          onClick={clearLog}
          className="text-xs text-gray-500 hover:text-gray-300 transition-colors px-2 py-0.5 rounded hover:bg-gray-800"
        >
          Clear
        </button>

        {/* Scroll to bottom */}
        {!autoScroll && (
          <button
            onClick={scrollToBottom}
            className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors px-2 py-0.5 rounded hover:bg-gray-800"
          >
            ↓ Bottom
          </button>
        )}

        {/* Close */}
        <button
          onClick={onClose}
          className="text-xs text-gray-500 hover:text-gray-300 transition-colors px-2 py-0.5 rounded hover:bg-gray-800 ml-1"
          aria-label="Close developer console"
        >
          ✕
        </button>
      </div>

      {/* Log entries */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto font-mono text-xs"
      >
        {filteredEntries.length === 0 ? (
          <p className="text-gray-700 p-3">No log entries yet.</p>
        ) : (
          filteredEntries.map((entry) => (
            <div
              key={entry.id}
              className="flex gap-2 px-3 py-0.5 hover:bg-gray-900/50 leading-5"
            >
              <span className="text-gray-700 shrink-0">{formatTime(entry.timestamp)}</span>
              <span className={`shrink-0 w-14 ${SOURCE_COLORS[entry.source]}`}>
                {SOURCE_LABELS[entry.source]}
              </span>
              <span className="text-gray-300 break-all">{entry.message}</span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
