import { calculateSchedules } from '../../store/scheduler';
import type { LogicalDiagram, VisualDiagram } from '../../types';
export type NarrativeBeat = { sequences: string[]; phase?: 'outbound' | 'return' };
export type BeatInterval = { start: number; end: number };
/** Use actual scheduler bounds, including nested calls and local delays. */
export function narrativeIntervals(logical: LogicalDiagram, visual: VisualDiagram, beats: NarrativeBeat[]): BeatInterval[][] {
  const schedules = calculateSchedules(logical.sequences, visual.timelines, logical.edges, logical.nodes);
  return beats.map(beat => beat.sequences.flatMap(id => {
    const schedule = schedules[id];
    const step = logical.sequences.find(item => item.id === id);
    if (!schedule || !step) return [];
    let { start, end } = schedule;
    const timing = visual.timelines[id];
    if (step.isRoundTrip && beat.phase === 'outbound') end = start + timing.duration / 2 + (timing.internalProcess?.duration ?? 0);
    if (step.isRoundTrip && beat.phase === 'return') start = end - timing.duration / 2;
    return [{ start, end }];
  }));
}
export function narrativeState(intervals: BeatInterval[][], time: number) {
  return intervals.map(ranges => ({
    active: ranges.some(range => time >= range.start && time < range.end),
    complete: ranges.length > 0 && ranges.every(range => time >= range.end),
  }));
}
