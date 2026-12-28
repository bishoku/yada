import type { AppState, ChatMessage, ChatSource, LogicalDiagram, VisualDiagram } from '../../types';
import { StorageService } from '../storage';
import { safeEntry } from '../storage/diagramIndex';
import { analyze, graphTools } from './graph';
import { activeSequencesAt } from '../../store/playbackModel';

export interface DocumentData {
  logical: LogicalDiagram;
  visual: VisualDiagram;
}
export function sourceExists({ logical, visual }: DocumentData, ref: ChatSource) {
  if (!ref.id) return true;
  const found = [
    logical.nodes.some((n) => n.id === ref.id) && 'node',
    logical.edges.some((e) => e.id === ref.id) && 'edge',
    logical.sequences.some((s) => s.id === ref.id) && 'step',
    visual?.annotations?.[ref.id] && 'note',
  ].filter(Boolean);
  return found.length === 1 && (!ref.kind || ref.kind === found[0]);
}

export type Snapshot = Pick<
  AppState,
  | 'logicalData'
  | 'visualData'
  | 'diagrams'
  | 'currentWorkspace'
  | 'activeDiagramId'
  | 'libraryComponents'
  | 'schedules'
  | 'selectedSequenceId'
  | 'language'
>;

export function summary(doc: LogicalDiagram) {
  return JSON.stringify({
    nodes: doc.nodes.slice(0, 100).map((n) => [n.id, n.name, n.type, n.parentId]),
    edges: doc.edges.slice(0, 120).map((e) => [e.id, e.sourceId, e.targetId, e.protocol, e.isAsync]),
    counts: [doc.nodes.length, doc.edges.length, doc.sequences.length],
    partial: doc.nodes.length > 100 || doc.edges.length > 120,
  });
}
export function history(messages: ChatMessage[], budget: number) {
  const result: ChatMessage[] = [];
  for (let i = messages.length - 1; i > 0; i--) {
    const u = messages[i - 1],
      a = messages[i];
    if (u.sender !== 'user' || a.sender !== 'assistant') continue;
    budget -= u.text.length + a.text.length + 100;
    if (budget < 0) break;
    result.unshift(u, a);
    i--;
  }
  return result;
}

export function workspaceContext(state: Snapshot, selection: string[], time: number, signal: AbortSignal) {
  const active = state.activeDiagramId!,
    catalog = state.diagrams,
    activeData = { logical: state.logicalData, visual: state.visualData };
  const cache = new Map<string, DocumentData>([[active, activeData]]);
  const inspected = new Set<string>();
  const sources = new Map<string, ChatSource>(),
    failed = new Set<string>();
  const diagramName = (id: string) => catalog.find((d) => d.id === id)?.name ?? id;
  const tr = state.language === 'tr';
  let scanned = false,
    partial = false;
  async function load(diagramId: string) {
    signal.throwIfAborted();
    const cached = cache.get(diagramId);
    if (cached) return cached;
    if (!catalog.some((d) => d.id === diagramId) || !safeEntry(diagramId)) throw Error('Unknown diagram');
    const data = JSON.parse(await StorageService.load_diagram(state.currentWorkspace!.path, diagramId));
    const logical: LogicalDiagram = data.logicalData ?? data.logical;
    if (!Array.isArray(logical?.nodes) || !Array.isArray(logical.edges)) throw Error('Invalid diagram');
    const value = {
      logical: { ...logical, sequences: logical.sequences ?? [] },
      visual: data.visualData ?? data.visual,
    };
    cache.set(diagramId, value);
    return value;
  }
  function cite(diagramId: string, id?: string) {
    const doc = cache.get(diagramId)!.logical;
    const item = doc.nodes.find((n) => n.id === id);
    const edge = doc.edges.find((e) => e.id === id);
    const name = (key: string) => doc.nodes.find((n) => n.id === key)?.name ?? key;

    if (id) sources.delete(JSON.stringify([diagramId, undefined]));
    if (
      id &&
      !item &&
      !edge &&
      !doc.sequences.some((s) => s.id === id) &&
      !cache.get(diagramId)?.visual?.annotations?.[id]
    )
      throw Error('Unknown reference');
    const seq = doc.sequences.find((step) => step.id === id);
    const process = seq && cache.get(diagramId)?.visual?.timelines?.[seq.id]?.internalProcess?.text;
    const links = item ? doc.edges.filter((e) => e.sourceId === id || e.targetId === id) : edge ? [edge] : [];
    const details = [
      item?.type,
      process,
      ...links
        .slice(0, 12)
        .map((e) =>
          [name(e.sourceId) + ' → ' + name(e.targetId), e.protocol, e.description]
            .filter(Boolean)
            .join(' · '),
        ),
    ]
      .filter(Boolean)
      .join('\n');
    const source: ChatSource = {
      diagramId,
      diagramName: diagramName(diagramId),
      kind: item ? 'node' : edge ? 'edge' : seq ? 'step' : id ? 'note' : undefined,
      id,
      name: item?.name ?? (edge ? (edge.protocol ?? edge.id) : id),
      details:
        details ||
        doc.nodes.length +
          ' ' +
          (tr ? 'bileşen' : 'components') +
          ' · ' +
          doc.edges.length +
          ' ' +
          (tr ? 'bağlantı' : 'connections'),
    };
    sources.set(JSON.stringify([diagramId, id]), source);
    return source;
  }
  async function reference(ref: ChatSource) {
    try {
      const data = await load(ref.diagramId);
      if (!sourceExists(data, ref)) throw Error('Source no longer exists');
      const { logical } = data;
      const source = cite(ref.diagramId, ref.id);
      return ref.id
        ? { ...source, node: logical.nodes.find((n) => n.id === ref.id) }
        : { ...source, summary: summary(logical) };
    } catch (e) {
      signal.throwIfAborted();
      failed.add(ref.diagramId);
      return { unavailable: ref.diagramId, id: ref.id };
    }
  }
  async function search(query: string) {
    scanned = true;
    const hits: ChatSource[] = [];
    for (const d of catalog) {
      try {
        const { logical, visual } = await load(d.id);
        inspected.add(d.id);
        const term = query.toLowerCase().trim();
        const matches = (...values: (string | undefined)[]) =>
          values.some((v) => v?.toLowerCase().includes(term));
        const addHit = (id?: string) => {
          if (hits.length < 40) hits.push(cite(d.id, id));
          else partial = true;
        };
        if (!term || matches(d.name)) addHit();
        if (!term) continue;
        for (const n of logical.nodes)
          if (matches(n.name, n.type, n.id, JSON.stringify(n.properties))) addHit(n.id);
        for (const e of logical.edges)
          if (matches(e.description, e.protocol, e.id, JSON.stringify(e.properties))) addHit(e.id);
        for (const step of logical.sequences)
          if (matches(visual?.timelines?.[step.id]?.internalProcess?.text)) addHit(step.id);
      } catch {
        signal.throwIfAborted();
        failed.add(d.id);
      }
    }
    return { hits, unavailable: [...failed] };
  }
  async function read(tool: string, args: Record<string, string>) {
    const { id, target, diagramId = active } = args;
    if (tool === 'search_workspace') return search(args.query ?? '');
    if (tool === 'get_component_library')
      return state.libraryComponents.map(({ componentId, name, category }) => ({
        componentId,
        name,
        category,
      }));
    if (tool === 'get_selection') return { selection, step: state.selectedSequenceId };
    if (tool === 'get_active_steps') return { time, steps: activeSequencesAt(state.schedules, time) };
    if (tool === 'get_simulation_schedule') return state.schedules;
    let data: DocumentData;
    try {
      data = await load(diagramId);
      cite(diagramId, id || undefined);
    } catch {
      signal.throwIfAborted();
      failed.add(diagramId);
      return { unavailable: diagramId, id };
    }
    const { logical, visual } = data;
    if (graphTools.includes(tool)) {
      const result = analyze(logical, tool, id, target);
      if (tool === 'find_path' && target) cite(diagramId, target);
      if ('partial' in result && result.partial) partial = true;
      return result;
    }
    if (tool === 'get_flow')
      return logical.sequences.map((s) => ({ ...s, timing: visual?.timelines?.[s.id] }));
    if (tool === 'get_diagram_overview') return summary(logical);
    if (tool === 'get_diagram_details') {
      const nodes = logical.nodes.filter((n) => !id || n.id === id),
        edges = logical.edges.filter((e) => !id || [e.sourceId, e.targetId, e.id].includes(id));
      return {
        nodes,
        edges,
        ...(args.view === 'layout' ? { layout: visual?.layoutNodes, notes: visual?.annotations } : {}),
      };
    }
    throw Error('Unknown tool');
  }
  return {
    read,
    reference,
    diagramName,
    active,
    selection,
    time,
    activeData,
    markPartial: () => {
      partial = true;
    },
    result: () => ({
      sources: [...sources.values()].slice(0, 40),
      coverage: [
        scanned
          ? tr
            ? `${inspected.size}/${catalog.length} diyagram incelendi`
            : `${inspected.size}/${catalog.length} diagrams inspected`
          : '',
        failed.size ? (tr ? 'Bazı kaynaklar okunamadı' : 'Some sources unavailable') : '',
        partial || failed.size > 0 || sources.size > 40 ? (tr ? 'Kısmi sonuç' : 'Partial results') : '',
      ]
        .filter(Boolean)
        .join(' · '),
    }),
  };
}
