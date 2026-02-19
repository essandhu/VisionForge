import { useState, useEffect } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { StatusDashboard } from "./components/StatusDashboard";
import { StatusBar } from "./components/StatusBar";
import { DevConsole } from "./components/DevConsole";
import { ModelRegistryPanel } from "./components/ModelRegistry/ModelRegistryPanel";
import { ModelDetail } from "./components/ModelRegistry/ModelDetail";
import { useSidecarHealth } from "./hooks/useSidecarHealth";
import { useModelRegistry } from "./hooks/useModelRegistry";

function App() {
  const [devConsoleOpen, setDevConsoleOpen] = useState(false);
  const health = useSidecarHealth();
  const {
    models,
    loading,
    selectedModelId,
    selectModel,
    loadModelFile,
    removeModel,
    updateModelEntry,
  } = useModelRegistry();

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

  const selectedModel = selectedModelId
    ? models.find((m) => m.id === selectedModelId) ?? null
    : null;

  function handleRemoveModel(id: string) {
    removeModel(id);
  }

  return (
    // h-screen = exactly viewport height (no page-level scroll); pb-8 clears fixed StatusBar
    <div className="flex flex-col h-screen bg-gray-950 text-gray-100 pb-8">
      <Group orientation="horizontal" className="flex-1 min-h-0">
        {/* Left sidebar: Model Registry — 25% default, 280px min (fits toolbar buttons), 40% max */}
        <Panel defaultSize="25%" minSize="280px" maxSize="40%">
          <ModelRegistryPanel
            models={models}
            loading={loading}
            selectedModelId={selectedModelId}
            onSelectModel={selectModel}
            onLoadModelFile={loadModelFile}
            onRemoveModel={removeModel}
          />
        </Panel>

        {/* Resize handle */}
        <Separator className="w-1 bg-gray-800 hover:bg-blue-500 transition-colors cursor-col-resize" />

        {/* Main content area */}
        <Panel defaultSize="75%">
          <div className="h-full overflow-y-auto">
            {selectedModel ? (
              <ModelDetail
                model={selectedModel}
                onUpdate={updateModelEntry}
                onRemove={handleRemoveModel}
              />
            ) : (
              <StatusDashboard health={health} />
            )}
          </div>
        </Panel>
      </Group>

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
