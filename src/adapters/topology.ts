import type { LogicalDiagram, VisualEdge } from '../types';
import type { DiagramImportResult, ImportFilter, ImportDiagnostic } from './types';
import { generateLayout } from './layoutGenerator';
import { serviceType } from './tempoAdapter';

const ports: Record<string, string> = { L: 'left:50', R: 'right:50', T: 'top:50', B: 'bottom:50' };
const clean = (s: string) =>
  s
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/<br\s*\/?>/gi, '\n');

export async function topology(raw: string, options: ImportFilter = {}): Promise<DiagramImportResult> {
  const logicalData: LogicalDiagram = { schemaVersion: 2, nodes: [], edges: [], sequences: [] };
  const { nodes, edges, sequences } = logicalData;
  const diagnostics: ImportDiagnostic[] = [];
  const warnings: string[] = [];
  const ids = new Map<string, string>();
  const styles = new Map<string, Partial<VisualEdge>>();
  const tr = options.language === 'tr';
  let direction: ImportFilter['direction'] = 'LR';
  const id = (key: string) => {
    if (!ids.has(key)) ids.set(key, 'graph-' + ids.size);
    return ids.get(key)!;
  };
  const byId = new Map<string, (typeof nodes)[number]>();
  function add(key: string, label?: string, type?: string, group?: string) {
    const uid = id(key);
    let node = byId.get(uid);
    if (!node) {
      node = { id: uid, name: label || key, type: type || serviceType(label || key) };
      nodes.push(node);
      byId.set(uid, node);
    } else if (label) {
      node.name = label;
      node.type = type || serviceType(label);
    }
    if (group) node.parentId = id(group);
    return uid;
  }
  function connect(sourceId: string, targetId: string, label: string, style: Partial<VisualEdge>) {
    const key = 'link-' + edges.length;
    edges.push({
      id: key,
      sourceId,
      targetId,
      isAsync: false,
      description: label,
      properties: { topology: true },
    });
    styles.set(key, style);
  }

  if (/^\s*architecture-beta\b/m.test(raw)) {
    const { parse } = await import('@mermaid-js/parser');
    const ast = await parse('architecture', raw);
    const icons: Record<string, string> = {
      database: 'database',
      disk: 'storage',
      server: 'server',
      cloud: 'external_api',
      internet: 'client',
    };
    for (const g of ast.groups) add(g.id, g.title, 'section', g.in);
    for (const s of ast.services) {
      const icon = s.icon?.split(':').pop();
      const type = icon && Object.hasOwn(icons, icon) ? icons[icon] : undefined;
      if (icon && !type) warnings.push((tr ? 'Yaklaşık ikon' : 'Icon fallback') + ' — ' + icon);
      add(s.id, s.title, type, s.in);
    }
    for (const j of ast.junctions) add(j.id, '•', 'service', j.in);
    if (ast.junctions.length)
      warnings.push(tr ? 'Bağlantı noktaları bileşen olarak gösteriliyor.' : 'Junctions are shown as components.');
    for (const e of ast.edges) {
      const reverse = e.lhsInto && !e.rhsInto;
      if (!ids.has(e.lhsId) || !ids.has(e.rhsId)) throw new Error('Unknown architecture endpoint');
      connect(id(reverse ? e.rhsId : e.lhsId), id(reverse ? e.lhsId : e.rhsId), '', {
        connectionType: 'bezier',
        sourceHandle: ports[reverse ? e.rhsDir : e.lhsDir],
        targetHandle: ports[reverse ? e.lhsDir : e.rhsDir],
        showArrow: !!(e.lhsInto || e.rhsInto),
        arrowStart: e.lhsInto && e.rhsInto ? 'triangle' : 'none',
        arrowEnd: e.lhsInto || e.rhsInto ? 'triangle' : 'none',
      });
    }
  } else {
    const stack: string[] = [];
    const lines = raw.split(/\r?\n/);
    for (const [i, line] of lines.entries())
      for (const segment of line.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
        let rest = segment.trim();
        if (!rest || rest.startsWith('%%')) continue;
        const header = rest.match(/^(?:graph|flowchart)(?:\s+(LR|TB|TD|BT|RL))?$/i);
        if (header) {
          direction = (header[1]?.toUpperCase().replace('TD', 'TB') || 'TB') as typeof direction;
          continue;
        }
        const group = rest.match(/^subgraph\s+([\w.-]+)\s*\[(.+)\]$|^subgraph\s+(.+)$/i);
        if (group) {
          const key = group[1] || group[3];
          if (stack.includes(key)) throw new Error('Recursive subgraph');
          add(key, clean(group[2] || key), 'section', stack.at(-1));
          stack.push(key);
          continue;
        }
        if (rest === 'end') {
          if (!stack.pop()) throw new Error('Unexpected end, line ' + (i + 1));
          continue;
        }
        const unsupported = () =>
          diagnostics.push({ line: i + 1, code: 'unsupportedStatement', source: segment.trim() });
        if (/^(style|classDef|class|click|linkStyle|direction|accTitle|accDescr)\b/.test(rest)) {
          unsupported();
          continue;
        }
        function readNode() {
          const m = rest.match(
            /^([\p{L}\p{N}_.-]+?)(?=\s|[\[({]|<?(?:--|==|-\.)|$)\s*(\[\(.*?\)\]|\[\[.*?\]\]|\[.*?\]|\(\(.*?\)\)|\(.*?\)|\{\{.*?\}\}|\{.*?\})?/u
          );
          if (!m) return;
          rest = rest.slice(m[0].length).trim();
          const shape = m[2];
          const label = shape && clean(shape.replace(/^[\[({]+|[\])}]+$/g, ''));
          const type = shape?.startsWith('[(') ? (/redis|cache/i.test(label!) ? 'cache' : 'database') : undefined;
          return add(m[1], label, type, stack.at(-1));
        }
        let source = readNode();
        if (!source) {
          unsupported();
          continue;
        }
        while (rest) {
          const arrow = rest.match(/^(<?(?:-->|---|==>|-\.->))(?:\s*\|([^|]*)\|)?\s*|^--\s+(.+?)\s+-->\s*/);
          if (!arrow) {
            unsupported();
            break;
          }
          rest = rest.slice(arrow[0].length).trim();
          const target = readNode();
          if (!target) {
            unsupported();
            break;
          }
          const token = arrow[1] || '-->';
          connect(source, target, clean(arrow[2] || arrow[3] || ''), {
            showArrow: token.endsWith('>'),
            arrowStart: token.startsWith('<') ? 'triangle' : 'none',
            arrowEnd: token.endsWith('>') ? 'triangle' : 'none',
            lineStyle: token.includes('.') ? 'dashed' : 'solid',
            strokeWidth: token.includes('=') ? 3 : 2,
          });
          source = target;
        }
      }
    if (stack.length) throw new Error('Missing subgraph end');
  }
  if (!nodes.some((n) => n.type !== 'section'))
    throw new Error(tr ? 'Bileşen bulunamadı.' : 'No components found.');
  const visualData = generateLayout(logicalData, {}, options.direction || direction, options.display || 'card');
  for (const [key, style] of styles) Object.assign(visualData.layoutEdges[key], style);
  let last: string | undefined;
  for (const key of options.route ?? []) {
    const edge = edges.find((e) => e.id === key);
    if (!edge || (last && edge.sourceId !== last)) break;
    const step = 'route-' + sequences.length;
    sequences.push({ id: step, stepNumber: sequences.length + 1, edgeId: key, isAsync: false });
    visualData.timelines[step] = { sequenceId: step, delay: 0, duration: 1000 };
    last = edge.targetId;
  }
  return { logicalData, visualData, diagnostics, warnings };
}
