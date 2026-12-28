import { create } from 'zustand';
import type { AppState } from '../../types';
import { seek } from '../../services/ai/playback';

type Binding = {
  scope: string | null;
  selected: string[];
  edge: string | null;
};

// Only the active editor with an open chat opts into selection observation.
// Shared and embedded canvases should not install a global selection listener.
export const useChatCanvas = create<Binding>(() => ({ scope: null, selected: [], edge: null }));
export const canvasScope = (path: string, id: string) => JSON.stringify([path, id]);

export function observeCanvas(path: string, id: string) {
  const scope = canvasScope(path, id);
  useChatCanvas.setState({ scope, selected: [], edge: null });
  return () => {
    if (useChatCanvas.getState().scope === scope)
      useChatCanvas.setState({ scope: null, selected: [], edge: null });
  };
}
export function selectionChanged({ nodes, edges }: { nodes: { id: string }[]; edges: { id: string }[] }) {
  const next = [...nodes, ...edges].map((n) => n.id);
  const { selected } = useChatCanvas.getState();
  if (next.length !== selected.length || next.some((n, i) => n !== selected[i]))
    useChatCanvas.setState({ selected: next });
}
export function focus(state: AppState, id?: string) {
  if (!id) return;
  if (state.logicalData.nodes.some((n) => n.id === id) || state.visualData.annotations?.[id])
    state.setFocusedNodeId(id);
  else if (state.logicalData.edges.some((e) => e.id === id)) useChatCanvas.setState({ edge: id });
  else if (state.logicalData.sequences.some((s) => s.id === id)) seek(state, id);
  else throw Error(state.language === 'tr' ? 'Kaynak bulunamadı' : 'Source unavailable');
}
