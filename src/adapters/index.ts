import type { DiagramAdapter } from './types';
import { mermaidMetadata, tempoMetadata } from './metadata';

export const isTrace = (id?: string | null) => id === tempoMetadata.id;
export const isTopology = (id?: string | null) => id === 'mermaid-flowchart' || id === 'mermaid-architecture';

export const availableAdapters: DiagramAdapter[] = [
  {
    ...tempoMetadata,
    name: 'OpenTelemetry / Grafana Tempo',
    parse: async (...args) => (await import('./tempoAdapter')).tempoAdapter.parse(...args),
    extractMetadata: async (raw) => (await import('./tempoAdapter')).prepareTrace(raw).metadata,
  },
  {
    ...mermaidMetadata,
    parse: async (...args) => (await import('./mermaidAdapter')).mermaidAdapter.parse(...args),
  },
  ...['Flowchart', 'Architecture'].map((name): DiagramAdapter => ({
    ...mermaidMetadata,
    id: 'mermaid-' + name.toLowerCase(),
    name: 'Mermaid ' + name,
    description: name,
    parse: async (...args) => (await import('./topology')).topology(...args),
  })),
];

export function markdownBlocks(text: string) {
  return Array.from(text.matchAll(/^`{3}(mermaid)\s*\r?\n([\s\S]*?)^`{3}\s*$/gim), (m) => m[2].trim());
}

export function detectFormat(text: string, filename = '') {
  const content = text.replace(/^\s*%%.*$/gm, '').trim();
  if (/^sequence-?diagram\b/im.test(content)) return 'mermaid-sequence';
  if (/^(?:graph|flowchart)(?:[ \t]+(?:LR|RL|TD|TB|BT)\b|[ \t]*$)/im.test(content)) return 'mermaid-flowchart';
  if (/^architecture-beta\b/m.test(content)) return 'mermaid-architecture';
  if (/^[\[{]/.test(content)) {
    try {
      const data = JSON.parse(content);
      if (data.resourceSpans || data.batches || data[0]?.scopeSpans || data[0]?.instrumentationLibrarySpans)
        return 'tempo-otlp';
    } catch {
      /* keep editable input */
    }
  }
  if (/\.(mmd|mermaid)$/i.test(filename) || /->>/.test(content)) return 'mermaid-sequence';
  return '';
}
