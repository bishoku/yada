import type { TraceMetadata, TraceSummary } from './types';

type Fields = Record<string, string | number | boolean>;
export type Span = {
  id: string;
  parent?: string;
  trace: string;
  service: string;
  name: string;
  start: bigint;
  end: bigint;
  fields: Fields;
  resource: Fields;
  kind: string;
  error: boolean;
  events: string[];
  links: string[];
};
export const millis = (n: bigint) => Number(n) / 1e6;

function fields(input: any): Fields {
  const out: Fields = Object.create(null);
  for (const { key, value } of Array.isArray(input)
    ? input
    : Object.entries(input ?? {}).map(([key, value]) => ({ key, value }))) {
    if (!key || /authorization|cookie|token|secret|password|statement|query\.text|body|header/i.test(key))
      continue;
    const v = value?.Value ?? value;
    const scalar =
      v?.stringValue ??
      v?.StringValue ??
      v?.boolValue ??
      v?.BoolValue ??
      v?.doubleValue ??
      (v?.intValue != null || v?.IntValue != null ? Number(v.intValue ?? v.IntValue) : v);
    if (['string', 'number', 'boolean'].includes(typeof scalar))
      out[key] = typeof scalar === 'string' ? scalar.split(/[?#]/)[0] : scalar;
  }
  return out;
}

function nanos(value: unknown, factor = 1n) {
  if (value == null || !/^\d+$/.test(String(value))) throw new Error('Invalid span timestamp');
  return BigInt(String(value)) * factor;
}

function normalise(raw: any, resource: Fields): Span {
  const attrs = fields(raw.attributes ?? raw.tags);
  const service = String(resource['service.name'] ?? 'unknown-service');
  const ns = resource['service.namespace'];
  const kind = String(raw.kind ?? attrs['span.kind'] ?? '')
    .replace('SPAN_KIND_', '')
    .toLowerCase();
  const start = nanos(raw.startTimeUnixNano ?? raw.start_time_unix_nano);
  const end = nanos(raw.endTimeUnixNano ?? raw.end_time_unix_nano);
  const id = raw.spanId ?? raw.span_id ?? raw.spanID;
  const trace = raw.traceId ?? raw.trace_id ?? raw.traceID;
  if (!id || !trace || end < start) throw new Error('Invalid span ID or duration');
  const parent =
    raw.parentSpanId ??
    raw.parent_span_id ??
    raw.parentSpanID ??
    raw.references?.find((r: any) => r.refType === 'CHILD_OF' && (!r.traceID || r.traceID === trace))?.spanID;
  const status = raw.status?.code;
  const error =
    status === 2 ||
    status === '2' ||
    raw.events?.some((e: any) => e.name === 'exception') === true ||
    status === 'STATUS_CODE_ERROR' ||
    String(attrs.error) === 'true' ||
    Number(attrs['http.response.status_code'] ?? attrs['http.status_code']) >= 400;
  const events = (raw.events ?? []).map((e: any) => String(e.name ?? '').slice(0, 80));
  const links = (raw.links ?? raw.references ?? [])
    .filter((l: any) => l.refType !== 'CHILD_OF' && (l.traceId ?? l.traceID ?? trace) === trace)
    .map((l: any) => l.spanId ?? l.spanID)
    .filter(Boolean);
  let name = String(raw.name ?? raw.operationName ?? 'Call').split(/[?#]/)[0];
  if (/^(select|insert|update|delete from|with)\s/i.test(name)) name = name.split(' ')[0].toUpperCase();
  return {
    id,
    trace,
    parent,
    service: ns ? ns + '/' + service : service,
    kind,
    start,
    end,
    name,
    error,
    events,
    links,
    resource,
    fields: {
      ...resource,
      ...attrs,
      'service.name': service,
      'span.name': name,
      'span.error': error,
      'span.kind': kind,
    },
  };
}

export function readTraces(raw: string) {
  const data = JSON.parse(raw);
  const spans: Span[] = [];
  const resources =
    data.resourceSpans ?? data.batches?.flatMap((batch: any) => batch.resourceSpans ?? [batch]) ?? data;
  if (!Array.isArray(resources)) throw new Error('Expected OTLP resourceSpans or Tempo batches');
  for (const resource of resources) {
    const attrs = fields(resource.resource?.attributes);
    for (const group of resource.scopeSpans ?? resource.instrumentationLibrarySpans ?? []) {
      for (const span of group.spans ?? []) spans.push(normalise(span, attrs));
    }
  }
  if (!spans.length) throw new Error('No spans found');
  return groupSpans(spans);
}

export function groupSpans(spans: Span[]) {
  const groups = new Map<string, Span[]>();
  const values = new Map<string, Set<string | boolean | number>>();
  for (const span of spans) {
    if (!groups.has(span.trace)) groups.set(span.trace, []);
    groups.get(span.trace)!.push(span);
    for (const [key, value] of Object.entries(span.fields)) {
      if (!values.has(key)) values.set(key, new Set());
      if (values.get(key)!.size < 200) values.get(key)!.add(value);
    }
  }
  const traces: TraceSummary[] = [];
  for (const [id, items] of groups) {
    items.sort((a, b) => Number(a.start - b.start));
    const end = items.reduce((max, s) => (s.end > max ? s.end : max), items[0].end);
    traces.push({
      id,
      count: items.length,
      name: items[0].name,
      duration: millis(end - items[0].start),
      errors: items.filter((s) => s.error).length,
    });
  }
  const metadata: TraceMetadata = {
    traces,
    attributes: Array.from(values, ([key, set]) => ({
      key,
      type: typeof [...set][0] as 'string' | 'number' | 'boolean',
      values: [...set],
    })).sort((a, b) => a.key.localeCompare(b.key)),
  };
  return { groups, metadata };
}
