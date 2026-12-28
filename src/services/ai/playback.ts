import { simulationClock } from '../../store/simulationClock';
import type { AppState } from '../../types';
export function stops(state: Pick<AppState, 'schedules' | 'logicalData' | 'visualData'>) {
  const groups = new Map<number, { id: string; text: string }[]>();
  const { logicalData: doc, schedules, visualData } = state;
  for (const seq of doc.sequences) {
    const edge = doc.edges.find((e) => e.id === seq.edgeId),
      start = schedules[seq.id]?.start;
    if (!edge || !Number.isFinite(start)) continue;
    const name = (id: string) => doc.nodes.find((n) => n.id === id)?.name;
    const text = [
      name(edge.sourceId) + ' → ' + name(edge.targetId),
      edge.description || edge.protocol,
      visualData.timelines[seq.id]?.internalProcess?.text,
    ]
      .filter(Boolean)
      .join(' · ');
    if (!groups.has(start)) groups.set(start, []);
    groups.get(start)!.push({ id: seq.id, text });
  }
  return [...groups].sort(([a], [b]) => a - b).map(([time, steps]) => ({ time, steps }));
}
export function seek(state: AppState, id: string) {
  const target = state.schedules[id];
  if (!Number.isFinite(target?.start)) throw Error('Unknown step');
  state.pausePlayback();
  state.setSelectedSequenceId(id);
  state.setCurrentTime(target.start);
}
export function playUntil(state: AppState, id: string) {
  const start = state.schedules[id]?.start;
  if (!Number.isFinite(start)) throw Error('Unknown step');
  if (start === 0) {
    seek(state, id);
    return () => {};
  }
  if (simulationClock.getTime() >= start) state.startPlayback();
  else state.resumePlayback();
  return simulationClock.scheduleStop(start, () => seek(state, id));
}
