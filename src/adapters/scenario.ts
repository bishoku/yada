import type { LogicalDiagram, SequenceStep, VisualDiagram } from '../types';
import type { MermaidEvent } from '../types/mermaid';
import type { ScenarioChoice } from './types';

// Compile a playback projection while retaining all original branches for round trips.
export function compileScenario(
  logical: LogicalDiagram,
  visual: VisualDiagram,
  selected: Record<string, number> = {}
) {
  const metadata = logical.sequenceDiagram!;
  const choices: ScenarioChoice[] = [];
  const source = new Map(logical.sequences.map((s) => [s.id, s]));
  const steps: SequenceStep[] = [];
  const used = new Set<string>();
  const repeats: string[] = [];
  const copies = new Map<string, string[]>();
  let work = 0,
    parallel = false;
  function visit(events: MermaidEvent[], cursor: number, depth = 0): number {
    if (depth > 64) throw new Error('Too many nested blocks');
    for (const event of events) {
      if (++work > 20000) throw new Error('Scenario too large');
      if (event.type === 'message') {
        const step = source.get(event.sequenceId)!;
        const id = used.has(step.id) ? 'repeat-' + steps.length : step.id;
        if (id !== step.id) {
          repeats.push(id);
          if (!copies.has(step.id)) copies.set(step.id, []);
          copies.get(step.id)!.push(id);
        }
        used.add(step.id);
        steps.push({ ...step, id, stepNumber: cursor + 1 });
        visual.timelines[id] = { sequenceId: id, duration: 1000, delay: cursor * 1000, absoluteDelay: true };
        cursor++;
      }
      if (event.type !== 'fragment') continue;
      const { sectionId: id, kind, branches, label } = event;
      const choice = selected[id];
      if ((kind === 'alt' || kind === 'loop' || kind === 'opt') && !choices.some((c) => c.id === id)) {
        choices.push({
          id,
          kind,
          label: label || kind,
          options: branches.map((b, i) => b.label || (!i ? label : '') || String(i + 1)),
        });
      }
      if (kind === 'par') {
        parallel = true;
        let end = cursor;
        for (const b of branches) end = Math.max(end, visit(b.events, cursor, depth + 1));
        cursor = end;
      } else {
        if (kind === 'opt' && choice === 0) continue;
        const count = kind === 'loop' ? Math.max(1, Math.min(20, choice ?? 1)) : 1;
        for (let n = 0; n < count; n++)
          for (const [i, b] of branches.entries()) {
            if (kind === 'alt' && choice >= 0 && choice !== i) continue;
            cursor = visit(b.events, cursor, depth + 1);
          }
      }
    }
    return cursor;
  }
  visit(metadata.events, 0);
  const omitted = logical.sequences.filter((s) => !used.has(s.id));
  if (omitted.length) metadata.omitted = omitted;
  if (repeats.length) {
    metadata.repeats = repeats;
    for (const frame of metadata.frames ?? []) {
      const ids = frame.properties?.sequenceIds;
      if (Array.isArray(ids)) ids.push(...ids.flatMap((id) => copies.get(id) ?? []));
    }
  }
  // Retain the editor's relative source-chain timing for ordinary messages.
  if (!parallel) {
    const sourceReady = new Map<string, number>();
    const edges = new Map(logical.edges.map((e) => [e.id, e]));
    let floor = 0;
    steps.forEach((step, index) => {
      const edge = edges.get(step.edgeId)!;
      const start = index * 1000;
      const base = sourceReady.get(edge.sourceId) ?? floor;
      visual.timelines[step.id] = { sequenceId: step.id, duration: 1000, delay: Math.max(0, start - base) };
      if (!step.isAsync) {
        sourceReady.set(edge.targetId, start + 1000);
        floor = start + 1000;
      }
    });
  }
  logical.sequences = steps;
  return choices;
}
