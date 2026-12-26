import type { DiagramAdapter } from './types';
import { mermaidMetadata, tempoMetadata } from './metadata';

export const isTrace = (id?: string | null) => id === tempoMetadata.id || id === 'har';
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
  {
    id: 'plantuml',
    name: 'PlantUML Sequence',
    description: 'Import a PlantUML sequence diagram.',
    supportedFormats: ['.puml', '.plantuml', '.pu', '.txt'],
    importMethod: 'text-modal',
    parse: async (...args) => (await import('./plantuml')).plantSequence(...args),
  },
  {
    id: 'har',
    name: 'HTTP Archive (HAR)',
    description: 'Replay browser requests from a HAR recording.',
    supportedFormats: ['.har', '.json'],
    importMethod: 'text-modal',
    parse: async (raw, options) => (await import('./har')).prepareHar(raw, options?.language).convert(options),
    extractMetadata: async (raw) => (await import('./har')).prepareHar(raw).metadata,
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
  return Array.from(text.matchAll(/^`{3}(mermaid|plantuml|puml)\s*\r?\n([\s\S]*?)^`{3}\s*$/gim), (m) => {
    const body = m[2].trim();
    return !/^mermaid$/i.test(m[1]) && !/^@startuml\b/im.test(body) ? '@startuml\n' + body + '\n@enduml' : body;
  });
}

export function detectFormat(text: string, filename = '') {
  const content = text.replace(/^\s*%%.*$/gm, '').trim();
  if (/^@startuml\b/im.test(content)) return 'plantuml';
  if (/^sequence-?diagram\b/im.test(content)) return 'mermaid-sequence';
  if (/^(?:graph|flowchart)(?:[ \t]+(?:LR|RL|TD|TB|BT)\b|[ \t]*$)/im.test(content)) return 'mermaid-flowchart';
  if (/^architecture-beta\b/m.test(content)) return 'mermaid-architecture';
  if (/^[\[{]/.test(content)) {
    try {
      const data = JSON.parse(content);
      if (Array.isArray(data?.log?.entries)) return 'har';
      if (data.resourceSpans || data.batches || data[0]?.scopeSpans || data[0]?.instrumentationLibrarySpans)
        return 'tempo-otlp';
    } catch {
      /* keep editable input */
    }
  }
  if (/\.(puml|plantuml|pu)$/i.test(filename)) return 'plantuml';
  if (/\.har$/i.test(filename)) return 'har';
  if (/\.(mmd|mermaid)$/i.test(filename) || /->>/.test(content)) return 'mermaid-sequence';
  return '';
}
