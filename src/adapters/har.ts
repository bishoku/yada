import { convertTrace } from './tempoAdapter';
import { evaluateFilterAST } from '../utils/filterEvaluator';
import { groupSpans, millis, type Span } from './traceInput';
import type { ImportFilter } from './types';

type Entry = {
  request?: { method?: string; url?: string };
  response?: { status?: number; content?: { mimeType?: string } };
  startedDateTime?: string;
  time?: number;
  pageref?: string;
  _resourceType?: string;
};

const analytics =
  /(^|\.)(google-analytics\.com|googletagmanager\.com|doubleclick\.net|segment\.io|segment\.com|mixpanel\.com|amplitude\.com|hotjar\.com|plausible\.io)$/i;
const asset = /\.(?:m?js|css|woff2?|ttf|eot|otf|svg|gif|png|jpe?g|ico|avif|webp|mp[34]|webm|map)$/i;

// Only copy allowlisted values. Even a page title or a page reference may be a URL.
function request(entry: Entry, i: number, pages: Map<string, string>): Span | undefined {
  const method = entry?.request?.method;
  const status = entry?.response?.status;
  const duration = entry?.time;
  const date = entry?.startedDateTime;
  if (
    typeof method !== 'string' ||
    !/^[a-z]{1,24}$/i.test(method) ||
    typeof status !== 'number' ||
    !Number.isInteger(status) ||
    status < 0 ||
    status > 599 ||
    typeof duration !== 'number' ||
    duration < 0 ||
    !Number.isSafeInteger(Math.round(duration * 1e6)) ||
    typeof date !== 'string' ||
    !Number.isFinite(Date.parse(date))
  )
    return;
  let url: URL;
  try {
    url = new URL(entry.request?.url ?? '');
  } catch {
    return;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  const start =
    BigInt(Date.parse(date)) * 1000000n + BigInt((date.match(/\.(\d+)/)?.[1] ?? '').padEnd(9, '0').slice(3, 9));
  const end = start + BigInt(Math.round(duration * 1e6));
  const path = url.pathname;
  const kind = String(entry._resourceType ?? '').toLowerCase();
  const mime = String(entry.response?.content?.mimeType ?? '');
  const api =
    ['xhr', 'fetch', 'xmlhttprequest'].includes(kind) ||
    /json|graphql/i.test(mime) ||
    /\/(api|graphql)(\/|$)/i.test(path);
  const isStatic =
    !api &&
    (asset.test(path) ||
      ['image', 'font', 'stylesheet', 'script', 'media'].includes(kind) ||
      /^(image|font|video|audio)\/|^text\/css/i.test(mime));
  const key = typeof entry.pageref === 'string' ? entry.pageref : '';
  if (!pages.has(key)) pages.set(key, String(pages.size + 1));
  const error = status === 0 || status >= 400;
  const name = method.toUpperCase() + ' ' + path + ' · ' + (status || '—');
  return {
    trace: pages.get(key)!,
    id: 'request-' + i,
    service: url.host,
    name,
    start,
    end,
    kind: 'browser',
    error,
    events: [],
    links: [],
    resource: {},
    fields: {
      'service.name': url.host,
      'http.request.method': method.toUpperCase(),
      'http.response.status_code': status,
      'url.path': path,
      'request.api': api,
      'request.static': isStatic,
      'request.analytics': analytics.test(url.hostname),
      'request.failed': error,
    },
  };
}

export function prepareHar(raw: string, language = 'en') {
  const tr = language === 'tr';
  let entries: unknown;
  try {
    entries = JSON.parse(raw).log?.entries;
  } catch {
    /* avoid leaking fragments of invalid JSON in errors */
  }
  if (!Array.isArray(entries))
    throw new Error(tr ? 'Geçerli bir HAR dosyası seçin.' : 'Choose a HAR file with log.entries.');
  const pages = new Map<string, string>();
  const requests: Span[] = [];
  entries.forEach((entry, i) => {
    const span = request(entry, i, pages);
    if (span) requests.push(span);
  });
  if (!requests.length)
    throw new Error(
      tr ? 'Zaman bilgisi olan HTTP isteği bulunamadı.' : 'No timed HTTP requests found in this HAR.'
    );
  const skipped = entries.length - requests.length;
  const { groups, metadata } = groupSpans(requests);
  const traces = metadata.traces!;
  for (const t of traces) t.name = (tr ? 'Sayfa ' : 'Page ') + t.id;
  function convert(options: ImportFilter = {}) {
    const page = traces.find((t) => t.id === options.traceId) ?? traces[0];
    const filtered = groups
      .get(page.id)!
      .filter(
        (s) =>
          (!options.ast?.rules.length || evaluateFilterAST(s.fields, options.ast)) &&
          (!options.apiOnly || s.fields['request.api']) &&
          (options.hideStatic === false || !s.fields['request.static']) &&
          (!options.hideAnalytics || !s.fields['request.analytics']) &&
          (!options.failedOnly || s.error)
      )
      .map((s) => (options.groupByHost === false ? { ...s, service: s.service + s.fields['url.path'] } : s));
    // Bound playback to the visible requests while retaining gaps and overlaps.
    const end = filtered.reduce((max, s) => (s.end > max ? s.end : max), filtered[0]?.end ?? 0n);
    const stats = {
      ...page,
      count: filtered.length,
      duration: millis(end - (filtered[0]?.start ?? 0n)),
      errors: filtered.filter((s) => s.error).length,
    };
    const input = { metadata: { ...metadata, traces: [stats] }, groups: new Map([[page.id, filtered]]) };
    const result = convertTrace(input, { ...options, ast: undefined }, true);
    // Leave room for simultaneous HTTP labels on parallel connections.
    const { layoutNodes, layoutEdges } = result.visualData;
    for (const node of result.logicalData.nodes.slice(1)) layoutNodes[node.id].x += 160;
    const byTarget = new Map<string, string[]>();
    for (const edge of result.logicalData.edges) {
      if (!byTarget.has(edge.targetId)) byTarget.set(edge.targetId, []);
      byTarget.get(edge.targetId)!.push(edge.id);
    }
    for (const ids of byTarget.values()) {
      if (ids.length > 1)
        ids.forEach((id, i) => {
          layoutEdges[id].labelPosition = i % 2 ? 68 : 32;
        });
    }
    if (skipped)
      result.warnings = [
        tr
          ? skipped + ' geçersiz veya HTTP dışı kayıt atlandı.'
          : skipped + ' invalid or non-HTTP entries skipped.',
      ];
    return result;
  }
  return { metadata, convert };
}
