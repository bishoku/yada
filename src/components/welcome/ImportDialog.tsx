import { useMemo, useRef, useState } from 'react';
import { FileUp, Link2, Clipboard, ArrowRight } from 'lucide-react';
import { availableAdapters, detectFormat, markdownBlocks } from '../../adapters';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useAppStore } from '../../store/useAppStore';
import { isTauri } from '../../services/storage';
import { RefImportModal } from './components/RefImportModal';

type Props = {
  onClose: () => void;
  onProject?: (file: File) => void;
  source?: string;
  initialFormat?: string;
  onText: (id: string, text: string) => void;
};

export function ImportDialog({ onClose, onProject, source = '', initialFormat = '', onText }: Props) {
  const tr = useAppStore((s) => s.language) === 'tr';
  const [mode, setMode] = useState(source ? 'text' : 'file');
  const [file, setFile] = useState<File>();
  const [draft, setDraft] = useState(source);
  const [fileText, setFileText] = useState('');
  const raw = mode === 'file' ? fileText : draft;
  const filename = mode === 'file' ? file?.name : undefined;
  const [format, setFormat] = useState(initialFormat);
  const [block, setBlock] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const blocks = useMemo(() => markdownBlocks(raw), [raw]);
  const text = blocks[block] ?? raw;
  const project = mode === 'file' && file && /\.(dproj|png|svg)$/i.test(file.name);
  const auto = useMemo(() => detectFormat(text, filename), [text, filename]);
  const id = format || auto;
  const reset = () => {
    setBlock(0);
    setFormat('');
    setError('');
  };
  async function read(f?: File) {
    if (!f) return;
    setBusy(true);
    try {
      setFile(f);
      reset();
      setFileText(/\.(dproj|png|svg)$/i.test(f.name) ? '' : await f.text());
    } catch (e) {
      setFile(undefined);
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function browse() {
    if (!isTauri()) return input.current?.click();
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const path = await open({ multiple: false });
      if (!path) return;
      const { readFile } = await import('@tauri-apps/plugin-fs');
      const bytes = await readFile(path);
      await read(new File([new Uint8Array(bytes)], path.split(/[/\\]/).pop()!));
    } catch (e) {
      setError(String(e));
    }
  }
  if (mode === 'reference') return <RefImportModal onClose={() => setMode('file')} />;
  return (
    <Dialog title={tr ? 'YADA’ya aktar' : 'Import to YADA'} onClose={onClose}>
      <div className="yada-import space-y-4 text-sm">
        {onProject && (
          <div className="flex gap-1 flex-wrap">
            <Button
              variant={mode === 'file' ? 'primary' : 'secondary'}
              onClick={() => {
                reset();
                setMode('file');
              }}
            >
              <FileUp size={16} />
              {tr ? 'Dosya' : 'File'}
            </Button>
            <Button
              variant={mode === 'text' ? 'primary' : 'secondary'}
              onClick={() => {
                reset();
                setMode('text');
              }}
            >
              <Clipboard size={16} />
              {tr ? 'Metin yapıştır' : 'Paste text'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                reset();
                setMode('reference');
              }}
            >
              <Link2 size={16} />
              {tr ? 'Referans' : 'Reference'}
            </Button>
          </div>
        )}
        {mode === 'file' ? (
          <>
            <input
              hidden
              type="file"
              ref={input}
              accept=".dproj,.png,.svg,.mmd,.mermaid,.txt,.md,.json,.har,.puml,.plantuml,.pu"
              onChange={(e) => {
                void read(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              className={
                'w-full rounded-xl border-2 border-dashed p-6 flex flex-col items-center gap-2 break-all cursor-pointer ' +
                (over ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-300 dark:border-slate-600')
              }
              disabled={busy}
              onClick={browse}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                void read(e.dataTransfer.files[0]);
              }}
            >
              <FileUp className="text-indigo-500" size={25} />
              <strong>{file?.name || (tr ? 'Dosyayı buraya bırak' : 'Drop a file here')}</strong>
              <span className="text-indigo-600 dark:text-indigo-300">{tr ? 'Dosya seç' : 'Browse files'}</span>
            </button>
            <div className="text-xs leading-6 text-slate-600 dark:text-slate-300">
              <b>YADA</b>
              {' · .dproj · '}
              {tr ? 'YADA verisi içeren PNG / SVG' : 'PNG / SVG with YADA data'}
              <br />
              {'Mermaid · PlantUML · Markdown'}
              <br />
              {'OpenTelemetry · Tempo · HAR'}
            </div>
          </>
        ) : (
          <textarea
            autoFocus
            data-dialog-autofocus=""
            aria-label={tr ? 'Kaynak metin' : 'Source text'}
            className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-600 font-mono text-xs"
            rows={10}
            placeholder={'sequenceDiagram\n    Client->>API: GET /orders'}
            value={raw}
            onChange={(e) => {
              setDraft(e.target.value);
              reset();
            }}
          />
        )}
        {blocks.length > 1 && (
          <select
            aria-label={tr ? 'Markdown bloğu' : 'Markdown block'}
            value={block}
            onChange={(e) => {
              setBlock(+e.target.value);
              setFormat('');
            }}
          >
            {blocks.map((b, i) => (
              <option key={i} value={i}>
                {i + 1} · {b.slice(0, 70)}
              </option>
            ))}
          </select>
        )}
        {!project && (
          <label className="block">
            {tr ? 'Biçim' : 'Format'}
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="">
                {auto
                  ? 'Auto · ' + availableAdapters.find((a) => a.id === auto)?.name
                  : tr
                    ? 'Otomatik algıla'
                    : 'Auto-detect'}
              </option>
              {availableAdapters.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {text.trim() && !id && !project && (
          <p role="status">{tr ? 'Formatı listeden seç.' : 'Choose a format from the list.'}</p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {tr ? 'İptal' : 'Cancel'}
          </Button>
          <Button
            disabled={busy || (mode === 'file' && !file) || (!project && (!id || !text.trim()))}
            onClick={() => (project ? onProject?.(file!) : onText(id, text))}
          >
            {project ? (tr ? 'İçe aktar' : 'Import') : tr ? 'Önizle' : 'Preview'}
            <ArrowRight size={15} />
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
