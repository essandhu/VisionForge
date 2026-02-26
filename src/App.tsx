import { useState, useEffect } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { StatusDashboard } from "./components/StatusDashboard";
import { StatusBar } from "./components/StatusBar";
import { DevConsole } from "./components/DevConsole";
import { ModelRegistryPanel } from "./components/ModelRegistry/ModelRegistryPanel";
import { ModelDetail } from "./components/ModelRegistry/ModelDetail";
import { DatasetRegistryPanel } from "./components/DatasetRegistry/DatasetRegistryPanel";
import { DatasetDetail } from "./components/DatasetRegistry/DatasetDetail";
import { RunSetupPanel } from "./components/BenchmarkRun/RunSetupPanel";
import { RunProgressDashboard } from "./components/BenchmarkRun/RunProgressDashboard";
import { RunResultsView } from "./components/BenchmarkRun/RunResultsView";
import { FloatingRunIndicator } from "./components/BenchmarkRun/FloatingRunIndicator";
import { useSidecarHealth } from "./hooks/useSidecarHealth";
import { useModelRegistry } from "./hooks/useModelRegistry";
import { useDatasetRegistry } from "./hooks/useDatasetRegistry";
import { useRunProgress } from "./hooks/useRunProgress";
import { useRunRegistry } from "./hooks/useRunRegistry";
import { updateRunStatus } from "./lib/runs";

type SidebarTab = 'models' | 'datasets' | 'benchmark';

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

  // Run registry — CRUD state for all runs
  const {
    runs,
    loading: _runsLoading,
    activeRunId,
    selectedRunId,
    startBenchmarkRun,
    cancelRun,
    selectRun,
    deleteRunEntry: _deleteRunEntry,
    refreshRuns,
    setActiveRunId,
  } = useRunRegistry(models, datasets);

  // SSE progress hook — hoisted to App root to avoid duplicate connections
  const runProgress = useRunProgress(activeRunId);

  // When run completes: persist metrics to SQLite, refresh list, auto-navigate
  useEffect(() => {
    if (runProgress.status === 'complete' && activeRunId) {
      const {
        finalMetrics,
        perClass,
        confusionMatrix,
        predictions,
        durationSecs,
      } = runProgress;

      // Persist results to SQLite BEFORE navigating — without this,
      // getRun(id) returns the stub row with empty metrics
      updateRunStatus(
        activeRunId,
        'complete',
        finalMetrics ?? {},
        perClass ?? [],
        confusionMatrix ?? [],
        predictions ?? [],
        durationSecs,
      )
        .then(() => refreshRuns())
        .then(() => {
          // Auto-navigate if user is on benchmark tab, otherwise FloatingRunIndicator
          // will show "Run Complete" and user clicks to navigate
          const runId = activeRunId;
          setActiveRunId(null);
          selectRun(runId);
          if (activeTab === 'benchmark') {
            // Already on benchmark tab — selectedRunId drives results view
          } else {
            // FloatingRunIndicator shows "Run Complete — View Results"
            // Clicking will call the onClick which sets activeTab='benchmark'
          }
        })
        .catch((err) => {
          console.error('[App] Failed to persist run results:', err);
          // Still clear active run to prevent hung state
          setActiveRunId(null);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runProgress.status, activeRunId]);

  // When run is cancelled: persist partial results to SQLite
  useEffect(() => {
    if (runProgress.status === 'cancelled' && activeRunId) {
      const {
        finalMetrics,
        perClass,
        confusionMatrix,
        predictions,
        durationSecs,
      } = runProgress;

      updateRunStatus(
        activeRunId,
        'cancelled',
        finalMetrics ?? {},
        perClass ?? [],
        confusionMatrix ?? [],
        predictions ?? [],
        durationSecs,
      )
        .then(() => refreshRuns())
        .then(() => {
          const runId = activeRunId;
          setActiveRunId(null);
          selectRun(runId);
        })
        .catch((err) => {
          console.error('[App] Failed to persist cancelled run results:', err);
          setActiveRunId(null);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runProgress.status, activeRunId]);

  // When run errors: persist error status to SQLite, refresh list, keep dashboard visible
  // Note: we do NOT clear activeRunId on error so the RunProgressDashboard stays
  // visible with the error message. The user can click "+ New Run" to navigate away.
  useEffect(() => {
    if (runProgress.status === 'error' && activeRunId) {
      const {
        finalMetrics,
        perClass,
        confusionMatrix,
        predictions,
        durationSecs,
      } = runProgress;

      updateRunStatus(
        activeRunId,
        'error',
        finalMetrics ?? {},
        perClass ?? [],
        confusionMatrix ?? [],
        predictions ?? [],
        durationSecs,
      )
        .then(() => refreshRuns())
        .catch((err) => {
          console.error('[App] Failed to persist error run status:', err);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runProgress.status, activeRunId]);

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

  // The active run record (for RunProgressDashboard)
  const activeRun = activeRunId ? runs.find((r) => r.id === activeRunId) ?? null : null;

  function handleRemoveModel(id: string) {
    removeModel(id);
  }

  function handleCancelRun() {
    if (activeRunId) {
      void cancelRun(activeRunId);
    }
  }

  function handleFloatingIndicatorClick() {
    setActiveTab('benchmark');
    // If run is complete, selectedRunId is already set by the useEffect above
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
        <DatasetDetail
          dataset={selectedDataset}
          onRemove={removeDataset}
        />
      );
    }
    if (activeTab === 'benchmark') {
      // Priority 1: active run in progress — show live dashboard
      if (activeRunId && activeRun) {
        return (
          <RunProgressDashboard
            progress={runProgress}
            run={activeRun}
            onCancel={handleCancelRun}
            onViewResults={() => {
              const runId = activeRunId;
              setActiveRunId(null);
              if (runId) selectRun(runId);
            }}
          />
        );
      }
      // Priority 2: selected completed/cancelled run — full results view
      if (selectedRunId) {
        const selectedRun = runs.find((r) => r.id === selectedRunId);
        if (selectedRun) {
          return (
            <RunResultsView
              run={selectedRun}
              modelName={models.find((m) => m.id === selectedRun.model_id)?.display_name ?? 'Unknown Model'}
              datasetName={datasets.find((d) => d.id === selectedRun.dataset_id)?.display_name ?? 'Unknown Dataset'}
              onNewRun={() => selectRun(null)}
            />
          );
        }
      }
      // Default: run setup panel
      return (
        <RunSetupPanel
          models={models}
          datasets={datasets}
          onStartRun={async (modelId, datasetId, displayName, batchSize, device) => {
            const run = await startBenchmarkRun(modelId, datasetId, displayName, batchSize, device);
            // Stay on benchmark tab — RunProgressDashboard renders automatically
            return run;
          }}
        />
      );
    }
    return <StatusDashboard health={health} />;
  }

  // Show floating indicator when there's an active run and user is NOT on benchmark tab
  const showFloatingIndicator = activeRunId !== null && activeTab !== 'benchmark';
  const activeRunRecord = activeRunId ? runs.find((r) => r.id === activeRunId) ?? null : null;

  return (
    // h-screen = exactly viewport height (no page-level scroll); pb-8 clears fixed StatusBar
    <div className="flex flex-col h-screen bg-gray-950 text-gray-100 pb-8">
      <Group orientation="horizontal" className="flex-1 min-h-0">
        {/* Left sidebar: tabbed Models/Datasets/Benchmark — 25% default, 280px min, 40% max */}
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
              <button
                onClick={() => setActiveTab('benchmark')}
                className={`flex-1 text-xs font-medium transition-colors border-b-2 relative ${
                  activeTab === 'benchmark'
                    ? 'text-white border-blue-500'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                Runs
                {/* Pulsing dot when there's an active run */}
                {activeRunId && activeTab !== 'benchmark' && (
                  <span className="absolute top-1.5 right-1.5 flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-500" />
                  </span>
                )}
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
              ) : activeTab === 'datasets' ? (
                <DatasetRegistryPanel
                  datasets={datasets}
                  loading={datasetsLoading}
                  selectedDatasetId={selectedDatasetId}
                  onSelectDataset={selectDataset}
                  onLoadDatasetFolder={loadDatasetFolder}
                  onRemoveDataset={removeDataset}
                />
              ) : (
                // Benchmark tab sidebar: New Run button + run list
                <div className="flex flex-col h-full">
                  {/* New Run button — always visible at top */}
                  <div className="p-3 border-b border-gray-800">
                    <button
                      onClick={() => {
                        // Clear active run if it errored (so progress dashboard dismisses)
                        if (activeRunId && runProgress.status === 'error') {
                          setActiveRunId(null);
                        }
                        selectRun(null);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
                    >
                      <span className="text-sm leading-none">+</span>
                      New Run
                    </button>
                  </div>
                  {/* Existing runs list */}
                  <div className="flex-1 overflow-y-auto p-3">
                    {runs.length === 0 ? (
                      <p className="text-xs text-gray-600 text-center mt-6">
                        No runs yet. Start a benchmark to see history here.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {runs.map((r) => (
                          <button
                            key={r.id}
                            onClick={() => {
                              if (r.id !== activeRunId) selectRun(r.id);
                            }}
                            className={`w-full text-left px-3 py-2 rounded text-xs transition-colors ${
                              r.id === selectedRunId || r.id === activeRunId
                                ? 'bg-gray-800 text-white'
                                : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium">{r.display_name}</span>
                              <span className={`text-xs shrink-0 ${
                                r.status === 'complete' ? 'text-green-400' :
                                r.status === 'running' ? 'text-blue-400' :
                                r.status === 'cancelled' ? 'text-amber-400' :
                                'text-red-400'
                              }`}>
                                {r.status}
                              </span>
                            </div>
                            <div className="text-gray-600 mt-0.5">{r.task_type} · {r.device}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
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

      {/* Floating run indicator — shown when active run and not on benchmark tab */}
      {showFloatingIndicator && activeRunRecord && (
        <FloatingRunIndicator
          progress={runProgress}
          runName={activeRunRecord.display_name}
          onClick={handleFloatingIndicatorClick}
        />
      )}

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
