import { useState, useEffect } from "react";
import { StatusDashboard } from "./components/StatusDashboard";
import { StatusBar } from "./components/StatusBar";
import { DevConsole } from "./components/DevConsole";
import { useSidecarHealth } from "./hooks/useSidecarHealth";

function App() {
  const [devConsoleOpen, setDevConsoleOpen] = useState(false);
  const health = useSidecarHealth();

  // Global keyboard shortcut: Ctrl+Shift+D toggles the developer console
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.shiftKey && e.key === "D") {
        e.preventDefault();
        setDevConsoleOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    // pb-8 = 32px bottom padding so content clears the fixed StatusBar
    <div className="flex flex-col min-h-screen bg-gray-950 text-gray-100 pb-8">
      <StatusDashboard health={health} />

      {/* DevConsole is always mounted (collects events even when hidden) */}
      <DevConsole
        open={devConsoleOpen}
        onClose={() => setDevConsoleOpen(false)}
      />

      <StatusBar health={health} />
    </div>
  );
}

export default App;
