import type { DiagramAdapter, DiagramImportResult, ImportFilter } from './types';
import type { LogicalDiagram, TimelineTiming } from '../types';
import { tempoMetadata } from './metadata';
import { generateLayout } from './layoutGenerator';
import { evaluateFilterAST } from '../utils/filterEvaluator';
import { millis, readTraces, type Span } from './traceInput';

function endpoint(s: Span) {
  const f = s.fields;
  const db = f['db.system.name'] || f['db.system'];
  const bus = f['messaging.system'];
  const dest = f['messaging.destination.name'] || f['messaging.destination'];
  const ns = f['db.namespace'] || f['db.name'];
  const rpc = f['rpc.system.name'] || f['rpc.system'];
  const http = f['http.request.method'] || f['http.method'] || f['http.route'];
  const protocol = String(
    bus ||
      (db
        ? /^(postgresql|postgres|mssql|microsoft.sql_server|mysql|sqlite|oracle|mariadb|cockroachdb|db2)$/i.test(
            String(db)
          )
          ? 'SQL'
          : db
        : rpc === 'grpc'
          ? 'gRPC'
          : rpc || (http ? 'HTTP' : ''))
  );
  let peer = f['peer.service'] || f['service.peer.name'];
  if (!peer && db) peer = ns ? db + ':' + ns : db;
  if (!peer && bus) peer = dest ? bus + ':' + dest : bus;
  if (!peer && ['client', '3'].includes(s.kind)) {
    peer = f['server.address'] || f['net.peer.name'];
    try {
      peer ||= new URL(String(f['url.full'] || f['http.url'])).host;
    } catch {
      /* no remote address */
    }
  }
  return { peer: peer ? String(peer) : '', protocol, db, bus };
}

export function serviceType(name: string) {
  const types: [RegExp, string][] = [
    [/redis|memcached|cache/i, 'cache'],
    [/postgres|mysql|mongo|sqlite|database|\bdb\b/i, 'database'],
    [/kafka|queue|rabbit|sqs/i, 'queue'],
    [/gateway|nginx/i, 'gateway'],
    [/worker|lambda|function|job/i, 'worker'],
    [/client|browser|customer|user|shopper/i, 'client'],
    [/llm|gpt|claude|ollama|gemini/i, 'llm'],
    [/agent/i, 'ai_agent'],
    [/auth|identity|keycloak/i, 'auth'],
    [/storage|bucket|s3|blob/i, 'storage'],
    [/search|elastic|vector/i, 'search'],
    [/event|pubsub|bus/i, 'event_bus'],
    [/cloudfront|cdn/i, 'cdn'],
    [/server|api/i, 'server'],
  ];
  return types.find(([pattern]) => pattern.test(name))?.[1] ?? 'service';
}

export function convertTrace(
  input: ReturnType<typeof readTraces>,
  options: ImportFilter = {},
  browser = false
): DiagramImportResult {
  const stats = input.metadata.traces!.find((t) => t.id === options.traceId) ?? input.metadata.traces![0];
  const spans = input.groups.get(stats.id)!;
  const byId = new Map(spans.map((s) => [s.id, s]));
  if (byId.size !== spans.length) throw new Error('Duplicate span ID within trace');
  const selected = new Set(
    spans.filter((s) => {
      if (options.ast?.rules.length) return evaluateFilterAST(s.fields, options.ast);
      return !options.types?.length || options.types.some((t) => endpoint(s).protocol.toLowerCase() === t);
    })
  );
  const matched = selected.size;
  if (options.context !== false) {
    for (const s of selected) {
      const parent = byId.get(s.parent ?? '');
      if (parent) selected.add(parent);
    }
  }
  const logicalData: LogicalDiagram = { schemaVersion: 2, nodes: [], edges: [], sequences: [] };
  const { nodes, edges, sequences } = logicalData;
  const timelines: Record<string, TimelineTiming> = {};
  const services = new Map<string, string>();
  const node = (name: string, span: Span, type?: string) => {
    if (!services.has(name)) {
      const mapping =
        !type &&
        options.nodeTypeMappings?.find((rule) =>
          evaluateFilterAST(span.fields, { logicalOperator: 'AND', rules: [{ ...rule, field: rule.attribute }] })
        );
      const id = 'service-' + services.size;
      const inferred = serviceType(name);
      nodes.push({
        id,
        name,
        type:
          type ||
          (mapping && mapping.nodeType) ||
          (inferred === 'service' && /HTTP|RPC/.test(endpoint(span).protocol) ? 'server' : inferred),
      });
      services.set(name, id);
    }
    return services.get(name)!;
  };
  const scale =
    (options.simulationMultiplier || 1) *
    (options.timing === 'presentation' ? Math.max(1, 8000 / Math.max(1, stats.duration)) : 1);
  let missing = 0,
    group = 0,
    previous = -1;
  const childServices = new Map<string, string>();
  for (const s of selected)
    if (s.parent && ['2', 'server'].includes(s.kind)) childServices.set(s.parent, s.service);
  const attempts = new Map<string, number>();
  for (const s of spans) {
    if (!selected.has(s)) continue;
    const { peer, protocol, bus, db } = endpoint(s);
    const parent = byId.get(s.parent ?? '');
    if (s.parent && !parent) missing++;
    const client = browser ? node('Browser', s, 'client') : undefined;
    const own = node(s.service, s);
    const detailed = options.detail === 'detailed';
    const interactions: [string, string, boolean][] = [];
    const infra = options.detail !== 'services';
    if (client) interactions.push([client, own, false]);
    else if (peer && infra && !childServices.has(s.id)) {
      const other = node(
        peer,
        s,
        bus ? 'queue' : db ? (/redis|memcached/i.test(peer) ? 'cache' : 'database') : undefined
      );
      interactions.push(
        ['5', 'consumer'].includes(s.kind) ||
          /^(process|receive|consume)$/.test(
            String(s.fields['messaging.operation.type'] ?? s.fields['messaging.operation'])
          )
          ? [other, own, true]
          : [own, other, !!bus]
      );
    } else if (parent && selected.has(parent) && parent.service !== s.service) {
      interactions.push([node(parent.service, parent), own, !!bus]);
    } else if (detailed && !childServices.has(s.id)) interactions.push([own, own, false]);
    for (const id of s.links) {
      const source = byId.get(id);
      if (source && selected.has(source) && source !== parent)
        interactions.push([node(source.service, source), own, true]);
    }
    for (const [sourceId, targetId, isAsync] of interactions) {
      const edgeId = 'call-' + edges.length,
        id = 'span-' + sequences.length;
      const measured = {
        traceEnd: stats.duration * scale,
        start: millis(s.start - spans[0].start),
        duration: millis(s.end - s.start),
      };
      if (previous !== measured.start) group++;
      previous = measured.start;
      const key = JSON.stringify([sourceId, targetId, s.name]);
      const attempt = (attempts.get(key) ?? 0) + 1;
      attempts.set(key, attempt);
      const error = s.error || s.events.includes('exception');
      edges.push({
        id: edgeId,
        sourceId,
        targetId,
        isAsync,
        protocol:
          protocol ||
          (parent && childServices.get(parent.id) === s.service && endpoint(parent).protocol) ||
          undefined,
        description: (error ? '⚠ ' : '') + s.name + (attempt > 1 ? ' ×' + attempt : ''),
        properties: {
          error,
          attempt,
          ...(browser && { status: s.fields['http.response.status_code'] }),
          ...(detailed && { events: s.events }),
        },
      });
      sequences.push({ id, edgeId, stepNumber: group, isAsync, isRoundTrip: !isAsync && sourceId !== targetId });
      timelines[id] = {
        sequenceId: id,
        absoluteDelay: true,
        measured,
        delay: measured.start * scale,
        duration: Math.max(0.001, measured.duration * scale),
        animationMode: !isAsync && sourceId !== targetId ? 'roundTrip' : 'normal',
      };
    }
  }
  const visualData = generateLayout(logicalData, { timelines }, options.direction, options.display);
  let longest = 0;
  for (const t of Object.values(timelines)) longest = Math.max(longest, t.duration);
  for (const [index, step] of sequences.entries()) {
    const line = visualData.layoutEdges[step.edgeId];
    if (edges[index].properties?.error) line.color = '#dc2626';
    if (timelines[step.id].duration === longest && sequences.length > 1) line.strokeWidth = 3;
  }
  return {
    logicalData,
    visualData,
    summary: { duration: stats.duration, errors: stats.errors, missing, matched },
  };
}

// One parsed document per open preview. No global cache of telemetry.
export function prepareTrace(raw: string) {
  const input = readTraces(raw);
  return { metadata: input.metadata, convert: (options?: ImportFilter) => convertTrace(input, options) };
}

export const tempoAdapter: DiagramAdapter = {
  ...tempoMetadata,
  parse: async (raw, options) => prepareTrace(raw).convert(options),
  extractMetadata: async (raw) => prepareTrace(raw).metadata,
};
