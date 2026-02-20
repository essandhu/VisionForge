import { useState, useEffect } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { StatusDashboard } from "./components/StatusDashboard";
import { StatusBar } from "./components/StatusBar";
import { DevConsole } from "./components/DevConsole";
import { ModelRegistryPanel } from "./components/ModelRegistry/ModelRegistryPanel";
import { ModelDetail } from "./components/ModelRegistry/ModelDetail";
import { DatasetRegistryPanel } from "./components/DatasetRegistry/DatasetRegistryPanel";
import { useSidecarHealth } from "./hooks/useSidecarHealth";
import { useModelRegistry } from "./hooks/useModelRegistry";
import { useDatasetRegistry } from "./hooks/useDatasetRegistry";

type SidebarTab = 'models' | 'datasets';

function App() {
  const [devConsoleOpen, setDevConsoleOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('models');
  const health = useSidecarHealth();
  const {
    models,
    loading: modelsLoading,
    selectedModelId,
    selectModel,
    loadModelFile,
    removeModel,
    updateModelEntry,
  } = useModelRegistry();
  const {
    datasets,
    loading: datasetsLoading,
    selectedDatasetId,
    selectDataset,
    loadDatasetFolder,
    removeDataset,
  } = useDatasetRegistry();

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

  const selectedDataset = selectedDatasetId
    ? datasets.find((d) => d.id === selectedDatasetId) ?? null
    : null;

  function handleRemoveModel(id: string) {
    removeModel(id);
  }

  // Determine what to show in the main panel
  function renderMainPanel() {
    if (activeTab === 'models' && selectedModel) {
      return (
        <ModelDetail
          model={selectedModel}
          onUpdate={updateModelEntry}
          onRemove={handleRemoveModel}
        />
      );
    }
    if (activeTab === 'datasets' && selectedDataset) {
      return (
        <div className="h-full flex items-center justify-center">
          <div className="text-center max-w-sm">
            <div className="w-12 h-12 rounded-full bg-gray-800 flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 7v10c0 2 1 3 3 3h10c2 0 3-1 3-3V7M4 7c0-2 1-3 3-3h10c2 0 3 1 3 3M4 7h16" />
              </svg>
            </div>
            <h3 className="text-sm font-medium text-gray-300 mb-1">{selectedDataset.display_name}</h3>
            <p className="text-xs text-gray-500">Dataset detail coming in Plan 03-03</p>
          </div>
        </div>
      );
    }
    return <StatusDashboard health={health} />;
  }

  return (
    // h-screen = exactly viewport height (no page-level scroll); pb-8 clears fixed StatusBar
    <div className="flex flex-col h-screen bg-gray-950 text-gray-100 pb-8">
      <Group orientation="horizontal" className="flex-1 min-h-0">
        {/* Left sidebar: tabbed Models/Datasets — 25% default, 280px min (fits toolbar buttons), 40% max */}
        <Panel defaultSize="25%" minSize="280px" maxSize="40%">
          <div className="flex flex-col h-full">
            {/* Tab bar */}
            <div className="flex flex-shrink-0 h-9 bg-gray-900 border-b border-gray-800">
              <button
                onClick={() => setActiveTab('models')}
                className={`flex-1 text-xs font-medium transition-colors border-b-2 ${
                  activeTab === 'models'
                    ? 'text-white border-blue-500'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                Models
              </button>
              <button
                onClick={() => setActiveTab('datasets')}
                className={`flex-1 text-xs font-medium transition-colors border-b-2 ${
                  activeTab === 'datasets'
                    ? 'text-white border-blue-500'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                Datasets
              </button>
            </div>

            {/* Conditional panel rendering */}
            <div className="flex-1 min-h-0">
              {activeTab === 'models' ? (
                <ModelRegistryPanel
                  models={models}
                  loading={modelsLoading}
                  selectedModelId={selectedModelId}
                  onSelectModel={selectModel}
                  onLoadModelFile={loadModelFile}
                  onRemoveModel={removeModel}
                />
              ) : (
                <DatasetRegistryPanel
                  datasets={datasets}
                  loading={datasetsLoading}
                  selectedDatasetId={selectedDatasetId}
                  onSelectDataset={selectDataset}
                  onLoadDatasetFolder={loadDatasetFolder}
                  onRemoveDataset={removeDataset}
                />
              )}
            </div>
          </div>
        </Panel>

        {/* Resize handle */}
        <Separator className="w-1 bg-gray-800 hover:bg-blue-500 transition-colors cursor-col-resize" />

        {/* Main content area */}
        <Panel defaultSize="75%">
          <div className="h-full overflow-y-auto">
            {renderMainPanel()}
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
