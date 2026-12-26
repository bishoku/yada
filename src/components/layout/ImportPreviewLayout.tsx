import { useUiCopy } from '../../i18n/useUiCopy';
import { MermaidImportError } from '../../adapters/mermaidAdapter';
import type { DiagramImportResult, ImportFilter, TraceSummary } from '../../adapters/types';
import { ImportDialog } from '../welcome/ImportDialog';
import { ImportOptions } from './ImportOptions';
import { StorageService } from '../../services/storage';
import { prepareHar } from '../../adapters/har';
import { prepareTrace } from '../../adapters/tempoAdapter';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { DiagramCanvas } from '../canvas/DiagramCanvas';
import { TimelinePanel } from './TimelinePanel';
import { X, Save, Activity } from 'lucide-react';
import { availableAdapters, isTrace } from '../../adapters';
import { translations } from '../../i18n/translations';
import { WorkspacePickerModal } from './WorkspacePickerModal';

import { FilterAST, AttributeMetadata, NodeTypeMappingRule } from '../../adapters/types';
import { ActiveFiltersBar } from '../filters/ActiveFiltersBar';
import { AttributeSidebar } from '../filters/AttributeSidebar';
import { NodeTypeMapper } from '../filters/NodeTypeMapper';

const SequenceCanvas = React.lazy(() =>
  import('../sequence/SequenceDiagramCanvas').then((m) => ({ default: m.SequenceDiagramCanvas }))
);
export const ImportPreviewLayout: React.FC = () => {
  const uiCopy = useUiCopy();
  const setWorkspace = useAppStore((s) => s.setWorkspace);
  const importRawData = useAppStore((s) => s.importRawData);
  const importAdapterId = useAppStore((s) => s.importAdapterId);
  const loadImportPreview = useAppStore((s) => s.loadImportPreview);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const setImportState = useAppStore((s) => s.setImportState);
  const timelineHeight = useAppStore((s) => s.timelineHeight);
  const timelineOpen = useAppStore((s: any) => s.timelineOpen);
  const setTimelineHeight = useAppStore((s) => s.setTimelineHeight);

  const loadWorkspace = useAppStore((s) => s.loadWorkspace);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const language = useAppStore((s) => s.language);
  const fetchRecentWorkspaces = useAppStore((s) => s.fetchRecentWorkspaces);
  const importPreviewToWorkspace = useAppStore((s) => s.importPreviewToWorkspace);
  const importPreviewToNewWorkspace = useAppStore((s) => s.importPreviewToNewWorkspace);

  const [filterAst, setFilterAst] = useState<FilterAST | null>(null);
  const [attributes, setAttributes] = useState<AttributeMetadata[]>([]);
  const [selectedAttributes, setSelectedAttributes] = useState<string[]>([]);
  const [nodeTypeMappings, setNodeTypeMappings] = useState<NodeTypeMappingRule[]>([]);
  const [activeTab, setActiveTab] = useState<'filters' | 'mapping'>('filters');
  const [simulationMultiplier, setSimulationMultiplier] = useState<number>(1);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DiagramImportResult>();
  const [options, setOptions] = useState<ImportFilter>({});
  const [sequenceView, setSequenceView] = useState(false);
  const [edit, setEdit] = useState(false);
  const [showOptions, setShowOptions] = useState(window.innerWidth >= 760);
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [saveError, setSaveError] = useState('');
  const trace = isTrace(importAdapterId);
  const tr = language === 'tr';
  const diagnostics = result?.diagnostics ?? [];
  const logical = useAppStore((s) => s.logicalData);
  const reference =
    !importAdapterId && !importRawData && useAppStore.getState().currentWorkspace?.id === 'import-preview';
  const prepared = React.useMemo(() => {
    if (!trace || !importRawData || !importAdapterId) return;
    try {
      return importAdapterId === 'har' ? prepareHar(importRawData,language) : prepareTrace(importRawData);
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  }, [importRawData, importAdapterId, trace, language]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [isResizing, setIsResizing] = useState(false);
  const resizerRef = useRef<HTMLDivElement>(null);

  const t = translations[language];

  useEffect(() => {
    fetchRecentWorkspaces();
  }, [fetchRecentWorkspaces]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isResizing) return;
      const newHeight = window.innerHeight - e.clientY;
      const clampedHeight = Math.min(Math.max(140, newHeight), window.innerHeight * 0.7);
      setTimelineHeight(clampedHeight);
    },
    [isResizing, setTimelineHeight]
  );

  const handleMouseUp = useCallback(() => {
    setIsResizing(false);
  }, []);

  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    } else {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  useEffect(() => {
    if (prepared && !(prepared instanceof Error)) {
      setAttributes(prepared.metadata.attributes);
      setTraces(prepared.metadata.traces ?? []);
    }
  }, [prepared]);

  // Handle re-parsing when filters change
  useEffect(() => {
    if (!importRawData || !importAdapterId) return;

    const adapter = availableAdapters.find((a) => a.id === importAdapterId);
    if (!adapter) return;

    let cancelled = false;
    setReady(false);
    const reParse = async () => {
      setLoading(true);
      setParseError(null);
      try {
        if (prepared instanceof Error) throw prepared;
        const filters = {
          ...options,
          language,
          ast: filterAst ?? undefined,
          nodeTypeMappings,
          simulationMultiplier,
        };
        const result = prepared ? prepared.convert(filters) : await adapter.parse(importRawData, filters);
        if (cancelled) return;
        loadImportPreview(result.logicalData, result.visualData);
        setResult(result);
        setReady(result.logicalData.nodes.length > 0);
      } catch (err) {
        if (cancelled) return;
        setResult(undefined);
        setParseError(
          err instanceof MermaidImportError
            ? `${t.mermaid.line} ${err.line}: ${t.mermaid.errors[err.code]}`
            : String(err instanceof Error ? err.message : err)
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    const timeout = setTimeout(() => {
      reParse();
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [
    filterAst,
    nodeTypeMappings,
    simulationMultiplier,
    importRawData,
    importAdapterId,
    language,
    prepared,
    options,
    loadImportPreview,
  ]);

  const handleCancel = async () => {
    // Leave while still marked as a temporary preview, which is explicitly discarded.
    if (!(await setWorkspace(null))) return;
    setViewMode('freeform');
    setImportState(null, null);
  };

  const handleSaveConfirm = async (
    targetWorkspacePath: string | null,
    _targetWorkspaceName: string,
    isNew: boolean,
    newWorkspaceName?: string,
    targetDiagramName?: string
  ) => {
    const finalDiagName = targetDiagramName || 'Imported Diagram';
    let path = targetWorkspacePath;
    let diagramId = '';

    setSaveError('');
    setLoading(true);
    try {
      if (!(await StorageService.requestLocalFolderPermission()))
        throw new Error(tr ? 'Klasöre yazma izni gerekli.' : 'Folder write permission required.');
      if (isNew && newWorkspaceName) {
        const result = await importPreviewToNewWorkspace(newWorkspaceName, finalDiagName);
        path = result.ws.path;
        diagramId = result.diagramId;
      } else if (targetWorkspacePath) {
        diagramId = await importPreviewToWorkspace(targetWorkspacePath, finalDiagName);
      }

      setPickerOpen(false);

      const confirmed = await openConfirm({
        title: t.goToWorkspace,
        message: t.goToWorkspaceQuestion,
        type: 'info',
        confirmText: t.yes,
        cancelText: t.no,
      });

      if (confirmed && path && diagramId) {
        await loadWorkspace(path);
        const switchDiagram = useAppStore.getState().switchDiagram;
        await switchDiagram(diagramId);
        setViewMode('freeform');
        setImportState(null, null);
      } else {
        handleCancel();
      }
    } catch (err) {
      setPickerOpen(false);
      setSaveError(
        (tr ? 'Aktarım tamamlanamadı. Hedefi kontrol edin. ' : 'Import failed. Check the destination. ') +
          String(err)
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen w-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col overflow-hidden select-none transition-colors duration-300">
      {/* Top Bar */}
      <div className="min-h-12 flex-wrap gap-2 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between shrink-0 shadow-sm z-20">
        <div className="flex flex-wrap items-center gap-3">
          <Activity className="w-5 h-5 text-indigo-500" />
          <h1 className="font-bold text-slate-800 dark:text-slate-100">
            {availableAdapters.find((a) => a.id === importAdapterId)?.name ?? t.mermaid.previewTitle}
          </h1>
          {importAdapterId && (
            <button className="text-xs underline" onClick={() => setShowOptions(!showOptions)}>
              {tr ? 'Ayarlar' : 'Options'}
            </button>
          )}
          {!!logical.sequences.length && (
            <button className="text-xs underline" onClick={() => setSequenceView((v) => !v)}>
              {sequenceView ? (tr ? 'Mimari' : 'Architecture') : tr ? 'Sıralama' : 'Sequence'}
            </button>
          )}
          {importRawData && (
            <button className="text-xs underline" onClick={() => setEdit(true)}>
              {tr ? 'Kaynağı düzenle' : 'Edit source'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleCancel}
            className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg flex items-center gap-2 transition-colors"
          >
            <X className="w-4 h-4" />
            {uiCopy.cancel}
          </button>
          <button
            disabled={(!ready && !reference) || loading || !!parseError}
            onClick={() => {
              setSaveError('');
              setPickerOpen(true);
            }}
            className="px-4 py-2 text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg flex items-center gap-2 transition-colors shadow-sm"
          >
            <Save className="w-4 h-4" />
            {uiCopy.addToWorkspace}
          </button>
        </div>
      </div>

      {edit && (
        <ImportDialog
          source={importRawData ?? ''}
          initialFormat={importAdapterId ?? ''}
          onClose={() => setEdit(false)}
          onText={(id, text) => {
            setEdit(false);
            setOptions({});
            setSelectedAttributes([]);
            setFilterAst(null);
            setNodeTypeMappings([]);
            setSimulationMultiplier(1);
            setSequenceView(false);
            setImportState(id, text);
          }}
        />
      )}
      {saveError && (
        <p role="alert" className="px-4 py-2 text-red-600">
          {saveError}
        </p>
      )}
      {!parseError && (ready || reference) && (
        <div className="px-4 py-2 text-xs border-b border-slate-200 dark:border-slate-700">
          {logical.nodes.filter((n) => n.type !== 'section').length} {tr ? 'bileşen' : 'components'} ·{' '}
          {logical.edges.length} {tr ? 'bağlantı' : 'connections'} · {logical.sequences.length}{' '}
          {tr ? 'adım' : 'steps'}
          {result?.warnings?.map((warning, i) => (
            <span key={i}> · {warning}</span>
          ))}
        </div>
      )}
      {parseError && (
        <div role="alert" className="p-3 text-sm bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300">
          {parseError}
        </div>
      )}
      {diagnostics.length > 0 && (
        <details
          open
          className="px-4 py-2 text-xs bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200 max-h-36 overflow-auto"
        >
          <summary>
            {t.mermaid.diagnosticsTitle} ({diagnostics.length})
          </summary>
          <ul>
            {diagnostics.map((item, index) => (
              <li key={index}>
                {t.mermaid.line} {item.line}: {t.mermaid[item.code]} {item.source && <code>{item.source}</code>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Sidebar */}
        {importAdapterId && (
          <div
            className={
              (showOptions ? 'flex ' : 'hidden ') +
              'w-72 max-w-[85vw] max-md:absolute max-md:inset-y-0 max-md:z-30 overflow-auto bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex-col shrink-0'
            }
          >
            <ImportOptions
              adapter={importAdapterId}
              result={result}
              traces={traces}
              options={options}
              change={(patch) => setOptions({ ...options, ...patch })}
            />
            {trace && (
              <>
                <div className="flex border-b border-slate-200 dark:border-slate-800">
                  <button
                    onClick={() => setActiveTab('filters')}
                    className={`flex-1 py-2.5 text-xs font-semibold uppercase tracking-wider transition-colors ${activeTab === 'filters' ? 'text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600 dark:border-indigo-400 bg-indigo-50/50 dark:bg-indigo-500/10' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                  >
                    {uiCopy.filters}
                  </button>
                  <button
                    onClick={() => setActiveTab('mapping')}
                    className={`flex-1 py-2.5 text-xs font-semibold uppercase tracking-wider transition-colors ${activeTab === 'mapping' ? 'text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600 dark:border-indigo-400 bg-indigo-50/50 dark:bg-indigo-500/10' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                  >
                    {uiCopy.componentTypes}
                  </button>
                </div>
                <div className="flex-1 min-h-48 overflow-hidden relative">
                  {activeTab === 'filters' ? (
                    <AttributeSidebar
                      attributes={attributes}
                      selectedAttributes={selectedAttributes}
                      onToggleAttribute={(key) => {
                        setSelectedAttributes((prev) =>
                          prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
                        );
                      }}
                    />
                  ) : (
                    <NodeTypeMapper
                      attributes={attributes}
                      mappings={nodeTypeMappings}
                      onChange={setNodeTypeMappings}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Filter Bar */}
          {trace && (
            <ActiveFiltersBar
              attributes={attributes}
              selectedAttributes={selectedAttributes}
              onChange={setFilterAst}
              onRemoveAttribute={(key) => setSelectedAttributes((prev) => prev.filter((k) => k !== key))}
              simulationMultiplier={simulationMultiplier}
              onMultiplierChange={setSimulationMultiplier}
            />
          )}

          {/* Main Area */}
          <div className="flex-1 flex flex-col overflow-hidden relative">
            {/* Canvas — needs flex-1 + min-h-0 so React Flow fills remaining space */}
            <div className="flex-1 min-h-0 relative" style={{ overflow: 'hidden' }}>
              {loading && (
                <div className="absolute inset-0 z-50 bg-slate-50/50 dark:bg-slate-950/50 backdrop-blur-sm flex items-center justify-center">
                  <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                </div>
              )}
              {!parseError &&
                (sequenceView && logical.sequences.length ? (
                  <React.Suspense fallback={null}>
                    <SequenceCanvas />
                  </React.Suspense>
                ) : (
                  <DiagramCanvas />
                ))}
            </div>

            {/* Resizer splitter bar */}
            {timelineOpen && (
              <div
                ref={resizerRef}
                onMouseDown={handleMouseDown}
                className="h-1 bg-slate-200/60 hover:h-1.5 hover:bg-indigo-500 dark:bg-slate-800 dark:hover:bg-indigo-500 cursor-ns-resize transition-all duration-150 relative z-30 flex-shrink-0"
                title={uiCopy.resizeTimeline}
              />
            )}

            {/* Timeline panel — constrained height, does NOT grow */}
            <div
              style={{ height: timelineOpen ? timelineHeight : 'auto' }}
              className="border-t border-slate-200 dark:border-slate-800 z-10 shrink-0 select-none overflow-hidden"
            >
              <TimelinePanel />
            </div>
          </div>
        </div>
      </div>

      {pickerOpen && (
        <WorkspacePickerModal
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          mode="add"
          diagramName={
            importAdapterId
              ? `${availableAdapters.find((a) => a.id === importAdapterId)?.name || 'Imported'} Diagram`
              : 'Imported Diagram'
          }
          onConfirm={handleSaveConfirm}
        />
      )}
    </div>
  );
};
