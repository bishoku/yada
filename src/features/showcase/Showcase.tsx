import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight, Download, Maximize2, Play, Square, X } from 'lucide-react';
import { YadaPreview, buildYadaEditorUrl, type YadaDiagramData } from 'yada-preview';
import { assetUrl, exampleFromSearch, type Example, type ShowcaseLanguage } from './catalog';
import { ExampleGallery } from './ExampleGallery';
import { useNarrativePlayback } from './useNarrativePlayback';
import { narrativeIntervals, narrativeState } from './narrative';
import type { LogicalDiagram, VisualDiagram } from '../../types';
import { projectBlob } from './downloadProject';
import 'yada-preview/style.css';
import './showcase.css';

const labels = {
  en: { title: 'Architecture, explained in motion.', intro: 'Explore a flow. Play the messages. Make it your own.', library: 'Explore the examples', gallery: 'Architecture examples', play: 'Play flow', stop: 'Show PNG', expand: 'Expand diagram', png: 'Download PNG', project: 'Download project', edit: 'Edit a copy', back: 'Open YADA', steps: 'Follow the flow', scope: 'About this example', built: 'Built with YADA', close: 'Close', failed: 'The interactive preview could not load. You can still download the PNG or project.', loading: 'Preparing the interactive diagram…', copy: 'Copy example link', copied: 'Link copied', copyFailed: 'Copy the address from your browser to share this example.', note: 'Every PNG includes the editable diagram and its playback data.', editHelp: 'Edit this example in a temporary session. Download your edited project before closing.', editReady: 'Open the editor to customize this example.', editorError: 'The editor could not load. Download the project and import it in YADA.', retry: 'Try again', openEditor: 'Open editor', source: 'Download source trace', live: 'Live walkthrough', now: 'Playing', waiting: 'Follow the messages below', editedProject: 'Download edited project', exporting: 'Preparing your project…', exported: 'Project downloaded', exportFailed: 'Could not save the edited project. Try again.' },
  tr: { title: 'Mimariyi akışıyla anlatın.', intro: 'Bir akışı keşfedin. Mesajları oynatın. Kendinize uyarlayın.', library: 'Örnekleri keşfedin', gallery: 'Mimari örnekler', play: 'Akışı oynat', stop: 'PNG göster', expand: 'Diyagramı genişlet', png: 'PNG indir', project: 'Projeyi indir', edit: 'Bir kopyayı düzenle', back: 'YADA’yı aç', steps: 'Akışı takip edin', scope: 'Bu örnek hakkında', built: 'YADA ile hazırlandı', close: 'Kapat', failed: 'Etkileşimli önizleme yüklenemedi. PNG veya proje dosyasını indirebilirsiniz.', loading: 'Etkileşimli diyagram hazırlanıyor…', copy: 'Örnek bağlantısını kopyala', copied: 'Bağlantı kopyalandı', copyFailed: 'Örneği paylaşmak için tarayıcınızdaki adresi kopyalayın.', note: 'Her PNG, düzenlenebilir diyagramı ve oynatma verisini içerir.', editHelp: 'Bu örneği geçici bir oturumda düzenleyin. Kapatmadan önce düzenlediğiniz projeyi indirin.', editReady: 'Bu örneği uyarlamak için editörü açın.', editorError: 'Editör yüklenemedi. Projeyi indirip YADA’ya aktarabilirsiniz.', retry: 'Yeniden dene', openEditor: 'Editörü aç', source: 'Kaynak izi indir', live: 'Canlı akış', now: 'Oynatılıyor', waiting: 'Mesajları aşağıdan takip edin', editedProject: 'Düzenlenen projeyi indir', exporting: 'Proje hazırlanıyor…', exported: 'Proje indirildi', exportFailed: 'Düzenlenen proje kaydedilemedi. Yeniden deneyin.' },
};

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current!;
    element.showModal();
    return () => { element.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="showcase-modal" aria-label={title} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="modal-bar"><strong>{title}</strong><button autoFocus type="button" onClick={close} aria-label={document.documentElement.lang === 'tr' ? 'Kapat' : 'Close'}><X size={20} /></button></div>
    {children}
  </dialog>;
}

function EditorDialog({ data, host, language, title, close }: { data: YadaDiagramData; host: string; language: ShowcaseLanguage; title: string; close: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const t = labels[language];
  const latest = useRef(data);
  const pending = useRef(false);
  const exportTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  useEffect(() => {
    setReady(false); setFailed(false);
    const timer = setTimeout(() => setFailed(true), 20000);
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== new URL(host).origin) return;
      if (event.data?.type === 'SAVE_DIAGRAM') {
        try {
          const payload = event.data.payload;
          latest.current = { logicalData: JSON.parse(payload.logicalJson), visualData: JSON.parse(payload.visualJson) };
        } catch { setExportStatus(t.exportFailed); }
      }
      if (event.data?.type === 'CLOSE_DIAGRAM' && pending.current) {
        pending.current = false; clearTimeout(exportTimer.current);
        void projectBlob(latest.current, title).then(blob => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a'); link.href = url; link.download = 'yada-example-copy.dproj';
          link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setExportStatus(t.exported);
        }).catch(() => setExportStatus(t.exportFailed)).finally(() => setExporting(false));
      }
      if (event.data?.type === 'READY') {
        clearTimeout(timer); setReady(true); setFailed(false);
        frame.current.contentWindow?.postMessage({ type: 'LOAD_DIAGRAM', payload: {
          logicalJson: JSON.stringify(data.logicalData), visualJson: JSON.stringify(data.visualData),
        } }, new URL(host).origin);
      }
    };
    addEventListener('message', receive);
    return () => { clearTimeout(timer); removeEventListener('message', receive); clearTimeout(exportTimer.current); };
  }, [data, host, attempt, title, t]);
  return <Modal title={`${t.edit} · ${title}`} close={close}>
    <div className="editor-help"><p>{t.editHelp}</p><button type="button" disabled={!ready || exporting} onClick={() => {
      pending.current = true; setExporting(true); setExportStatus('');
      exportTimer.current = setTimeout(() => { pending.current = false; setExporting(false); setExportStatus(t.exportFailed); }, 20000);
      frame.current?.contentWindow?.postMessage({ type: 'REQUEST_SAVE_AND_CLOSE' }, new URL(host).origin);
    }}><Download size={15}/>{exporting ? t.exporting : t.editedProject}</button><span role="status">{exportStatus}</span></div>
    {!ready && <div className="editor-loading" role="status">{failed ? t.editorError : t.loading}{failed && <button type="button" onClick={() => setAttempt(value => value + 1)}>{t.retry}</button>}</div>}
    <iframe key={attempt} ref={frame} className="editor-frame" title={`${t.edit} · ${title}`} src={buildYadaEditorUrl({ yadaUrl: host, theme: 'light', lang: language })} />
  </Modal>;
}

function ExampleDetail({ example, language }: { example: Example; language: ShowcaseLanguage }) {
  const t = labels[language];
  const copy = example[language];
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [metadata, setMetadata] = useState<YadaDiagramData | null>(null);
  const [editing, setEditing] = useState(false);
  const section = useRef<HTMLElement>(null);
  const clock = useNarrativePlayback(section, playing && !editing, `${example.id}-${expanded}-${attempt}`);
  const intervals = useMemo(() => metadata?.logicalData && metadata.visualData
    ? narrativeIntervals(metadata.logicalData as unknown as LogicalDiagram, metadata.visualData as unknown as VisualDiagram, example.beats) : [], [metadata, example.beats]);
  const beats = narrativeState(intervals, clock.time);
  const progress = Math.min(100, Math.round(clock.time / clock.duration * 100));
  const onPreviewError = useCallback(() => { setFailed(true); setPlaying(false); }, []);
  const host = new URL(import.meta.env.BASE_URL, location.origin).href;
  const preview = <YadaPreview key={`${example.id}-${attempt}`} src={assetUrl(example.id, 'png')} yadaUrl={host}
    alt={copy.question} lang={language} theme="light" aspectRatio="16 / 10" width="100%" height="100%"
    className="showcase-preview" isSimulating={playing} onSimulationChange={setPlaying}
    onMetadataExtracted={setMetadata} allowFullscreen={false} showToolbar showPlayButton={false} onError={onPreviewError}
    loadingPlaceholder={<div className="preview-message" role="status">{t.loading}</div>}
    errorPlaceholder={() => <div className="preview-message" role="alert"><p>{t.failed}</p><button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>{t.retry}</button></div>}
    renderToolbar={toolbar => <div className="player-controls"><button type="button" className="primary" disabled={toolbar.isLoading || failed} onClick={toolbar.toggleSimulation}>
      {toolbar.isSimulating ? <Square size={16} /> : <Play size={16} />} {toolbar.isSimulating ? t.stop : t.play}
    </button><button type="button" disabled={!metadata || failed} onClick={() => { setPlaying(false); setExpanded(false); setEditing(true); }}>{t.edit}<ArrowUpRight size={16} /></button><span className="player-hint">{copy.category}</span><button type="button" onClick={() => setExpanded(value => !value)} aria-label={expanded ? t.close : t.expand}><Maximize2 size={17} /><span>{expanded ? t.close : t.expand}</span></button></div>} />;

  return <section ref={section} id="selected-example" className="example-detail" aria-labelledby="example-title" style={{ '--example-color': example.color } as React.CSSProperties}>
    <div className="detail-heading"><div><p className="eyebrow">{copy.category}</p><h2 id="example-title" tabIndex={-1}>{copy.question}</h2><p>{copy.description}</p></div>
      <div className="detail-actions"><a className="button primary" href={assetUrl(example.id, 'dproj')} download><Download size={16} />{t.project}</a>
        <a className="button" href={assetUrl(example.id, 'png')} download><Download size={16} />{t.png}</a>
        {example.sourceFile && <a className="button" href={`${import.meta.env.BASE_URL}showcase/${example.sourceFile}`} download><Download size={16}/>{t.source}</a>}
        <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(location.href); setStatus(t.copied); } catch { setStatus(t.copyFailed); } }}>{t.copy}</button>
      </div>
    </div>
    <div className="status" role="status">{status}</div>
    {expanded ? <Modal title={copy.title} close={() => setExpanded(false)}><div className="expanded-stage">{preview}</div></Modal> : <div className="detail-stage">{preview}</div>}
    {editing && metadata && <EditorDialog data={metadata} host={host} language={language} title={copy.title} close={() => setEditing(false)} />}
    <div className="example-notes"><div className="flow-narrative"><div className="narrative-heading"><h3>{t.steps}</h3>{playing && <span className="live-label"><i aria-hidden="true"/>{t.live}</span>}</div>
      {playing && <div className="narrative-progress" role="progressbar" aria-label={t.live} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clock.connected ? progress : 0}><span style={{ transform: `scaleX(${clock.connected ? progress / 100 : 0})` }}/></div>}
      <ol>{copy.steps.map((step, index) => <li key={step} data-active={playing && clock.connected && beats[index]?.active ? 'true' : undefined} data-complete={playing && clock.connected && beats[index]?.complete ? 'true' : undefined}><span className="flow-number" aria-hidden="true">{index + 1}</span><span>{step}</span>{playing && clock.connected && beats[index]?.active && <span className="flow-now">{t.now}</span>}</li>)}</ol></div>
      <aside><h3>{t.scope}</h3><p>{copy.assumption}</p><div className="feature-tags">{copy.features.map(feature => <span key={feature}>{feature}</span>)}</div>
        <p className="edit-note">{t.note}</p>
      </aside></div>
  </section>;
}

export default function Showcase() {
  const [language, setLanguage] = useState<ShowcaseLanguage>(() => new URLSearchParams(location.search).get('lang') === 'tr' ? 'tr' : 'en');
  const [selected, setSelected] = useState(() => exampleFromSearch(location.search));
  const t = labels[language];
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `${selected[language].title} · YADA`;
  }, [language, selected]);
  useEffect(() => {
    const restore = () => { setSelected(exampleFromSearch(location.search)); setLanguage(new URLSearchParams(location.search).get('lang') === 'tr' ? 'tr' : 'en'); };
    addEventListener('popstate', restore);
    return () => removeEventListener('popstate', restore);
  }, []);
  const navigate = (example: Example, lang = language) => {
    const url = new URL(location.href); url.searchParams.set('example', example.id); url.searchParams.set('lang', lang);
    history.pushState(null, '', url); setSelected(example); setLanguage(lang);
  };
  return <><header className="site-header"><a className="wordmark" href={import.meta.env.BASE_URL}>YADA<span>/ showcase</span></a><nav aria-label={language === 'tr' ? 'Sayfa gezinmesi' : 'Page navigation'}>
    <div className="language-toggle" role="group" aria-label={language === 'tr' ? 'Dil' : 'Language'}>{(['en','tr'] as const).map(lang => <button key={lang} type="button" aria-pressed={language === lang} onClick={() => navigate(selected, lang)}>{lang.toUpperCase()}</button>)}</div>
    <a href="https://github.com/bishoku/yada" target="_blank" rel="noreferrer">GitHub<ArrowUpRight size={14} /></a><a className="button" href={import.meta.env.BASE_URL}>{t.back}<ArrowUpRight size={15} /></a>
  </nav></header><main><section className="intro"><div><p className="eyebrow">{t.built}</p><h1>{t.title}</h1></div><p>{t.intro}</p></section>
    <ExampleGallery selected={selected} language={language} onSelect={example => {
      navigate(example);
      requestAnimationFrame(() => {
        document.getElementById('example-title')?.focus({ preventScroll: true });
        document.getElementById('selected-example')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      });
    }} />
    <ExampleDetail key={`${selected.id}-${language}`} example={selected} language={language} />
  </main><footer><a className="wordmark" href={import.meta.env.BASE_URL}>YADA</a><p>{t.note}</p><a href={import.meta.env.BASE_URL}><ArrowLeft size={15} />{t.back}</a></footer></>;
}
