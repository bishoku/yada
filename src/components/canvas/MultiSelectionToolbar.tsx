import { AppearancePicker } from '../../features/appearance/AppearancePicker';
import { appearanceCopy, supportsAppearance } from '../../features/appearance/nodeAppearance';
import { message } from '../../i18n/messages';
import React, { memo } from 'react';
import {
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  BoxSelect, ClipboardPaste,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

interface MultiSelectionToolbarProps {
  selectedNodeIds: string[];
  onClearSelection?: () => void;
}

export const MultiSelectionToolbar: React.FC<MultiSelectionToolbarProps> = memo(({
  selectedNodeIds,
  onClearSelection,
}) => {
  const language = useAppStore((s) => s.language);
  const alignSelectedNodes = useAppStore((s) => s.alignSelectedNodes);
  const distributeSelectedNodes = useAppStore((s) => s.distributeSelectedNodes);
  const packNodesIntoSection = useAppStore((s) => s.packNodesIntoSection);
  const deleteSelectedNodes = useAppStore((s) => s.deleteSelectedNodes);

  const apply = useAppStore(s => s.applyNodeAppearance);
  const clipboard = useAppStore(s => s.styleClipboard);
  const selectedModes = useAppStore(s => {
    if (selectedNodeIds.length < 2) return '';
    const ids = new Set(selectedNodeIds);
    const values = new Set(s.logicalData.nodes.filter(n => ids.has(n.id) && supportsAppearance(n.type))
      .map(n => s.visualData.layoutNodes[n.id]?.displayMode ?? 'default'));
    return values.size > 1 ? 'mixed' : values.values().next().value ?? '';
  });
  if (selectedNodeIds.length < 2) return null;

  const count = selectedNodeIds.length;


  const handleAlign = (alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => {
    alignSelectedNodes(selectedNodeIds, alignment);
  };

  const handleDistribute = (direction: 'horizontal' | 'vertical') => {
    distributeSelectedNodes(selectedNodeIds, direction);
  };

  const handlePack = () => {
    packNodesIntoSection(selectedNodeIds);
  };

  const handleDelete = () => {
    deleteSelectedNodes(selectedNodeIds);
    onClearSelection?.();
  };

  const handleButtonMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="yada-selection-toolbar nowheel nodrag nopan absolute top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-slate-800/80 shadow-xl shadow-black/10 animate-in fade-in slide-in-from-top-2 duration-200 select-none"
    >
      {/* Selection counter badge */}
      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 mr-1 select-none">
        {count} {message(language, "MultiSelectionToolbar.selected")}
      </span>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {selectedModes && <>
        <AppearancePicker compact language={language} value={selectedModes === 'mixed' ? undefined : selectedModes}
          onChange={mode => apply(selectedNodeIds, mode)} />
        {clipboard && <button type="button" className="p-1.5 cursor-pointer" title={appearanceCopy[language].paste}
          aria-label={appearanceCopy[language].paste} onClick={() => apply(selectedNodeIds, clipboard)}><ClipboardPaste size={16} /></button>}
        <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
      </>}

      {/* Horizontal Alignments */}
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handleAlign('left'); }}
        className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.alignLeft")}
      >
        <AlignStartVertical className="w-4 h-4" />
      </button>
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handleAlign('center'); }}
        className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.centerHorizontally")}
      >
        <AlignCenterVertical className="w-4 h-4" />
      </button>
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handleAlign('right'); }}
        className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.alignRight")}
      >
        <AlignEndVertical className="w-4 h-4" />
      </button>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Vertical Alignments */}
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handleAlign('top'); }}
        className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.alignTop")}
      >
        <AlignStartHorizontal className="w-4 h-4" />
      </button>
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handleAlign('middle'); }}
        className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.centerVertically")}
      >
        <AlignCenterHorizontal className="w-4 h-4" />
      </button>
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handleAlign('bottom'); }}
        className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.alignBottom")}
      >
        <AlignEndHorizontal className="w-4 h-4" />
      </button>

      {/* Distribution (Requires 3+ nodes) */}
      {count >= 3 && (
        <>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onMouseDown={handleButtonMouseDown}
            onPointerDown={handleButtonMouseDown}
            onClick={(e) => { e.stopPropagation(); handleDistribute('horizontal'); }}
            className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={message(language, "MultiSelectionToolbar.distributeHorizontally")}
          >
            <AlignHorizontalDistributeCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={handleButtonMouseDown}
            onPointerDown={handleButtonMouseDown}
            onClick={(e) => { e.stopPropagation(); handleDistribute('vertical'); }}
            className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={message(language, "MultiSelectionToolbar.distributeVertically")}
          >
            <AlignVerticalDistributeCenter className="w-4 h-4" />
          </button>
        </>
      )}

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Pack into Section */}
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handlePack(); }}
        className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-xs font-semibold transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.packSelectedIntoSection")}
      >
        <BoxSelect className="w-4 h-4" />
        <span>{message(language, "MultiSelectionToolbar.groupSection")}</span>
      </button>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Delete Selection */}
      <button
        type="button"
        onMouseDown={handleButtonMouseDown}
        onPointerDown={handleButtonMouseDown}
        onClick={(e) => { e.stopPropagation(); handleDelete(); }}
        className="p-1.5 rounded-lg text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
        title={message(language, "MultiSelectionToolbar.deleteSelected")}
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
});

MultiSelectionToolbar.displayName = 'MultiSelectionToolbar';
