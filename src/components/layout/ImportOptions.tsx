import { isTrace, isTopology } from '../../adapters';
import type { DiagramImportResult, ImportFilter, TraceSummary } from '../../adapters/types';
import { appearanceCopy, modes } from '../../features/appearance/nodeAppearance';
import { useAppStore } from '../../store/useAppStore';

type Props = {
  adapter: string;
  result?: DiagramImportResult;
  options: ImportFilter;
  traces: TraceSummary[];
  change: (patch: ImportFilter) => void;
};

export function ImportOptions({ adapter, result, options: o, traces, change }: Props) {
  const lang = useAppStore((s) => s.language);
  const tr = lang === 'tr';
  const har = adapter === 'har';
  const graph = isTopology(adapter);
  const { nodes = [], edges = [] } = result?.logicalData ?? {};
  const names = new Map(nodes.map((n) => [n.id, n.name]));
  const route = o.route ?? [];
  const last = edges.find((e) => e.id === route.at(-1))?.targetId;
  const paths = edges.filter((e) => !last || e.sourceId === last);
  const choices = o.choices ?? {};
  const fmt = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 3 });
  const stats = result?.summary;
  const calls = new Map(edges.map((edge) => [edge.id, edge]));
  const steps = new Map(result?.logicalData.sequences.map((step) => [step.id, step.edgeId]));
  if (isTrace(adapter))
    return (
      <div className="yada-import p-3 space-y-3 text-xs border-b border-slate-200 dark:border-slate-700">
        <label className="block">
          {har ? (tr ? 'Sayfa' : 'Page') : tr ? 'İstek izi' : 'Trace'}
          <select value={o.traceId ?? traces[0]?.id ?? ''} onChange={(e) => change({ traceId: e.target.value })}>
            {traces.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {fmt(t.duration)} ms {'·'} {t.count} {!har && ' · ' + t.id.slice(-8)}{' '}
                {t.errors ? '⚠' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label>
            {tr ? 'Zamanlama' : 'Timing'}
            <select
              value={o.timing ?? 'measured'}
              onChange={(e) => change({ timing: e.target.value as ImportFilter['timing'] })}
            >
              <option value="measured">{tr ? 'Ölçülen' : 'Measured'}</option>
              <option value="presentation">{tr ? 'Sunum' : 'Presentation'}</option>
            </select>
          </label>
          {har ? (
            <label>
              {tr ? 'Gruplama' : 'Group by'}
              <select
                value={o.groupByHost === false ? 'path' : 'host'}
                onChange={(e) => change({ groupByHost: e.target.value === 'host' })}
              >
                <option value="host">{tr ? 'Alan adı' : 'Domain'}</option>
                <option value="path">{tr ? 'Alan adı ve yol' : 'Domain and path'}</option>
              </select>
            </label>
          ) : (
            <label>
              {tr ? 'Ayrıntı' : 'Detail'}
              <select
                value={o.detail ?? 'infrastructure'}
                onChange={(e) => change({ detail: e.target.value as ImportFilter['detail'] })}
              >
                <option value="services">{tr ? 'Servisler' : 'Services'}</option>
                <option value="infrastructure">{tr ? 'Altyapı dahil' : 'With infra'}</option>
                <option value="detailed">{tr ? 'Tüm span’lar' : 'Detailed'}</option>
              </select>
            </label>
          )}
        </div>
        {har ? (
          <>
            {(
              [
                ['apiOnly', tr ? 'Yalnızca API istekleri' : 'API requests only'],
                ['hideStatic', tr ? 'Statik dosyaları gizle' : 'Hide static assets'],
                ['hideAnalytics', tr ? 'Analitik trafiğini gizle' : 'Hide analytics'],
                ['failedOnly', tr ? 'Yalnızca hatalı istekler' : 'Failed requests only'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex gap-2">
                <input
                  type="checkbox"
                  checked={o[key] ?? key === 'hideStatic'}
                  onChange={(e) => change({ [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
            <p className="leading-5 text-slate-500 dark:text-slate-400">
              {tr
                ? 'Başlıklar, çerezler, gövdeler ve sorgu parametreleri kaydedilmez. Paylaşmadan önce URL yollarını kontrol edin.'
                : 'Headers, cookies, bodies and query parameters are excluded. Review URL paths before sharing.'}
            </p>
          </>
        ) : (
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={o.context !== false}
              onChange={(e) => change({ context: e.target.checked })}
            />
            {tr ? 'Üst çağrıları dahil et' : 'Include parent calls'}
          </label>
        )}
        {stats && (
          <p>
            {fmt(stats.duration)} ms {'·'} {stats.matched} {tr ? 'eşleşme' : 'matched'} · {stats.errors}{' '}
            {tr ? 'hata' : 'errors'}{' '}
            {stats.missing > 0 && ' · ' + stats.missing + (tr ? ' eksik üst çağrı' : ' missing parents')}
          </p>
        )}
        {stats && !stats.matched && (
          <p role="status">{tr ? 'Filtreleri değiştirin.' : 'No matches. Adjust filters.'}</p>
        )}
        {stats && stats.matched > 0 && !edges.length && (
          <p>{tr ? 'İç çağrılar için ayrıntılı görünümü seçin.' : 'Select Detailed to see internal spans.'}</p>
        )}
        {har && result && stats && edges.length > 0 && (
          <details open>
            <summary className="cursor-pointer font-semibold">{tr ? 'İstek zamanları' : 'Request timing'}</summary>
            <ol className="max-h-36 overflow-y-auto mt-2 space-y-2 pr-1">
              {result.logicalData.sequences.map((step) => {
                const edge = calls.get(step.edgeId)!;
                const { start, duration } = result.visualData.timelines[step.id].measured!;
                const scale = 100 / Math.max(stats.duration, 0.001);
                return (
                  <li key={step.id}>
                    <div className="flex justify-between gap-2">
                      <span className="truncate" title={names.get(edge.targetId) + ' · ' + edge.description}>
                        {edge.description}
                      </span>
                      <span className="shrink-0 tabular-nums">{fmt(duration)} ms</span>
                    </div>
                    <div
                      className="mt-1 rounded-full h-1 bg-slate-200 dark:bg-slate-700 overflow-hidden"
                      title={'+' + fmt(start) + ' ms'}
                    >
                      <div
                        className={
                          'h-full min-w-px rounded-full ' +
                          (edge.properties?.error ? 'bg-red-500' : 'bg-indigo-500')
                        }
                        style={{ marginLeft: start * scale + '%', width: duration * scale + '%' }}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
          </details>
        )}
        {!har && edges.length > 0 && (
          <details>
            <summary className="cursor-pointer">
              {tr ? 'En uzun çağrılar ve hatalar' : 'Longest calls and errors'}
            </summary>
            {Object.values(result!.visualData.timelines)
              .sort((a, b) => b.duration - a.duration)
              .map((t, i) => {
                const edge = calls.get(steps.get(t.sequenceId) ?? '');
                if (i >= 5 && !edge?.properties?.error) return null;
                const events = edge?.properties?.events;
                return (
                  <p className="my-1 break-words" key={t.sequenceId}>
                    {edge?.description} · {fmt(t.measured!.duration)} ms
                    {Array.isArray(events) && events.length > 0 && ' · ' + events.join(', ')}
                  </p>
                );
              })}
          </details>
        )}
      </div>
    );
  return (
    <div className="yada-import space-y-4 p-4 text-sm overflow-auto">
      <label className="block">
        {appearanceCopy[lang].display}
        <select
          value={o.display ?? (graph ? 'card' : 'default')}
          onChange={(e) => change({ display: e.target.value as ImportFilter['display'] })}
        >
          {modes.map((m) => (
            <option key={m} value={m}>
              {appearanceCopy[lang][m]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        {tr ? 'Yerleşim' : 'Layout'}
        <select
          value={o.direction ?? ''}
          onChange={(e) => change({ direction: (e.target.value as ImportFilter['direction']) || undefined })}
        >
          <option value="">{tr ? 'Otomatik' : 'Auto'}</option>
          <option value="LR">→ {tr ? 'Sağa' : 'Left to right'}</option>
          <option value="TB">↓ {tr ? 'Aşağı' : 'Top to bottom'}</option>
          <option value="RL">← {tr ? 'Sola' : 'Right to left'}</option>
          <option value="BT">↑ {tr ? 'Yukarı' : 'Bottom to top'}</option>
        </select>
      </label>
      {graph && (
        <>
          <h3 className="font-semibold">{tr ? 'Oynatma rotası' : 'Playback route'}</h3>
          {!route.length && (
            <p className="text-xs">
              {tr
                ? 'Yalnızca mimari. Oynatmak için ilk bağlantıyı seçin.'
                : 'Architecture only. Choose a first hop to create a scenario.'}
            </p>
          )}
          {route.map((id, i) => {
            const edge = edges.find((e) => e.id === id);
            return (
              edge && (
                <p className="text-xs break-words" key={i}>
                  {i + 1}. {names.get(edge.sourceId)} → {names.get(edge.targetId)}
                </p>
              )
            );
          })}
          {paths.length > 0 && (
            <select
              aria-label={tr ? 'Bağlantı ekle' : 'Add hop'}
              value=""
              onChange={(e) => change({ route: [...route, e.target.value] })}
            >
              <option disabled value="">
                {tr ? 'Bağlantı ekle' : 'Add hop'}
              </option>
              {paths.map((e) => (
                <option key={e.id} value={e.id}>
                  {names.get(e.sourceId)} → {names.get(e.targetId)} {e.description}
                </option>
              ))}
            </select>
          )}
          {!!route.length && (
            <div className="flex gap-4 text-xs underline">
              <button onClick={() => change({ route: route.slice(0, -1) })}>{tr ? 'Geri al' : 'Undo hop'}</button>
              <button onClick={() => change({ route: [] })}>{tr ? 'Temizle' : 'Clear'}</button>
            </div>
          )}
        </>
      )}
      {result?.choices?.map((c) => {
        const value = choices[c.id] ?? (c.kind === 'alt' ? -1 : 1);
        const set = (n: number) => change({ choices: { ...choices, [c.id]: n } });
        return (
          <label className="block break-words" key={c.id}>
            {c.kind} · {c.label}
            {c.kind === 'loop' ? (
              <input
                type="number"
                min="1"
                max="20"
                value={value}
                onChange={(e) => set(Math.min(20, Math.max(1, Math.floor(+e.target.value))))}
              />
            ) : (
              <select value={value} onChange={(e) => set(+e.target.value)}>
                {c.kind === 'opt' ? (
                  <>
                    <option value={1}>{tr ? 'Dahil' : 'Include'}</option>
                    <option value={0}>{tr ? 'Atla' : 'Skip'}</option>
                  </>
                ) : (
                  <>
                    <option value={-1}>{tr ? 'Tüm dallar' : 'All branches'}</option>
                    {c.options.map((label, i) => (
                      <option key={i} value={i}>
                        {label}
                      </option>
                    ))}
                  </>
                )}
              </select>
            )}
          </label>
        );
      })}
    </div>
  );
}
