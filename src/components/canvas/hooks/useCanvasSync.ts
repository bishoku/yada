import { useEffect, useRef } from 'react';
import { Node, Edge } from '@xyflow/react';
import { useAppStore } from '../../../store/useAppStore';
import { toRfNode } from './utils';
import { getNodeDepth } from './sectionHierarchyUtils';

export const buildRfNodesFromState = (logicalData: any, visualData: any): Node[] => {
  const logicalNodes = logicalData.nodes || [];

  // Sort logical nodes topologically by depth ascending so parent nodes always precede child nodes
  const sortedLogical = [...logicalNodes].sort((a, b) => {
    const depthA = getNodeDepth(a.id, logicalNodes);
    const depthB = getNodeDepth(b.id, logicalNodes);
    if (depthA !== depthB) return depthA - depthB;
    const aS = a.type === 'section' ? 0 : 1;
    const bS = b.type === 'section' ? 0 : 1;
    return aS - bS;
  });

  const logicalRfNodes: Node[] = sortedLogical.map((ln) => {
    const vn = visualData.layoutNodes[ln.id] ?? { x: 0, y: 0 };
    return toRfNode(ln, vn, logicalNodes);
  });

  const annotations = visualData.annotations || {};
  const stickyRfNodes: Node[] = Object.keys(annotations).map((noteId) => {
    const vn = visualData.layoutNodes[noteId] ?? { x: 50, y: 50, width: 220, height: 160 };
    const ann = annotations[noteId];
    return toRfNode({ id: noteId, type: 'sticky_note', name: ann?.header || 'Sticky Note' }, vn);
  });

  const all = [...logicalRfNodes, ...stickyRfNodes];
  all.sort((a, b) => {
    const depthA = getNodeDepth(a.id, logicalNodes);
    const depthB = getNodeDepth(b.id, logicalNodes);
    if (depthA !== depthB) return depthA - depthB;
    const aS = a.type === 'sectionNode' ? 0 : 1;
    const bS = b.type === 'sectionNode' ? 0 : 1;
    return aS - bS;
  });
  return all;
};

export const buildRfEdgesFromState = (logicalData: any, visualData: any): Edge[] => {
  const nodeMap = new Map<string, any>((logicalData.nodes || []).map((n: any) => [n.id, n]));
  const validEdges = (logicalData.edges || []).filter((le: any) => {
    const src = nodeMap.get(le.sourceId);
    const tgt = nodeMap.get(le.targetId);
    // Disallow edges to/from sections or sticky notes
    if (!src || !tgt) return false;
    if (src.type === 'section' || tgt.type === 'section') return false;
    if (src.type === 'sticky_note' || tgt.type === 'sticky_note') return false;
    return true;
  });

  return validEdges.map((le: any) => {
    const ve = visualData.layoutEdges?.[le.id];
    return {
      id: le.id,
      type: 'customEdge',
      source: le.sourceId,
      target: le.targetId,
      sourceHandle: ve?.sourceHandle ? `${ve.sourceHandle}-source` : undefined,
      targetHandle: ve?.targetHandle ? `${ve.targetHandle}-target` : undefined,
      reconnectable: true,
    };
  });
};

export const useCanvasSync = (
  setRfNodes: React.Dispatch<React.SetStateAction<Node[]>>,
  setRfEdges: React.Dispatch<React.SetStateAction<Edge[]>>
) => {
  const layoutVersion = useAppStore((s) => s.layoutVersion);
  const visualDataRef = useRef(useAppStore.getState().visualData);
  const logicalDataRef = useRef(useAppStore.getState().logicalData);

  // Sync refs with store to avoid unnecessary dependency triggers
  // Also reactively sync ReactFlow state when logical nodes/edges or visual annotations change
  useEffect(() => {
    let hydrate: ReturnType<typeof setTimeout> | undefined;
    const unsub = useAppStore.subscribe((state, prevState) => {
      visualDataRef.current = state.visualData;
      logicalDataRef.current = state.logicalData;

      // Element ids are only unique within a document. Never carry a selection
      // (or a delayed edge hydration) over a tab/workspace change.
      const changedDocument = state.activeDiagramId !== prevState.activeDiagramId ||
        state.currentWorkspace?.path !== prevState.currentWorkspace?.path;
      if (changedDocument) setRfEdges([]);
      const nodesChanged = changedDocument ||
        state.logicalData.nodes !== prevState.logicalData.nodes ||
        state.visualData.annotations !== prevState.visualData.annotations;

      if (nodesChanged) {
        setRfNodes((prevRfNodes) => {
          const selectedIds = new Set(changedDocument ? [] : prevRfNodes.filter((n) => n.selected).map((n) => n.id));
          const freshNodes = buildRfNodesFromState(state.logicalData, state.visualData);
          return freshNodes.map((n) => ({
            ...n,
            selected: selectedIds.has(n.id),
          }));
        });
      }

      if (
        changedDocument || state.logicalData.edges !== prevState.logicalData.edges ||
        state.visualData.layoutEdges !== prevState.visualData.layoutEdges
      ) {
        if (changedDocument) clearTimeout(hydrate);
        else if (hydrate !== undefined) return;
        hydrate = setTimeout(() => {
          hydrate = undefined;
          const freshState = useAppStore.getState();
          setRfEdges(previous => {
            const selected = new Set(previous.filter(edge => edge.selected).map(edge => edge.id));
            return buildRfEdgesFromState(freshState.logicalData, freshState.visualData).map(edge => ({...edge,selected:selected.has(edge.id)}));
          });
        }, 50);
      }
    });
    return () => { clearTimeout(hydrate); unsub(); };
  }, [setRfNodes, setRfEdges]);

  // Hydrate the first document. Strict Mode may mount the effect twice.
  useEffect(() => {
    const state = useAppStore.getState();
    setRfNodes(buildRfNodesFromState(state.logicalData, state.visualData));
    const timer = setTimeout(() => {
      const current = useAppStore.getState();
      if (state.activeDiagramId === current.activeDiagramId && state.currentWorkspace?.path === current.currentWorkspace?.path && state.logicalData.edges === current.logicalData.edges && state.visualData.layoutEdges === current.visualData.layoutEdges)
        setRfEdges(buildRfEdgesFromState(current.logicalData, current.visualData));
    }, 50);
    return () => clearTimeout(timer);
  }, [setRfNodes, setRfEdges]);

  // ── Sync node positions on Layout Recalculation / Undo / Redo ──────────────
  useEffect(() => {
    if (layoutVersion === 0) return;
    const state = useAppStore.getState();
    setRfNodes((prevRfNodes) => {
      const selectedIds = new Set(prevRfNodes.filter((n) => n.selected).map((n) => n.id));
      const freshNodes = buildRfNodesFromState(state.logicalData, state.visualData);
      return freshNodes.map((n) => ({
        ...n,
        selected: selectedIds.has(n.id),
      }));
    });
  }, [layoutVersion, setRfNodes]);

  return { visualDataRef };
};
