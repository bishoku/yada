import { useEffect, useState } from 'react';
import { Check, Folder, FolderPlus, HardDrive, Pencil, X } from 'lucide-react';
import { useAppStore } from '../../../store/useAppStore';
import { StorageService } from '../../../services/storage';
import { IDBHandleService, type SavedDirectory } from '../../../services/storage/idbHandle';
import { FileSystemAccessDriver } from '../../../services/storage/drivers/FileSystemAccessDriver';
import { FolderError } from '../../../services/storage/folderAccess';
import { experienceCopy } from '../../../i18n/experienceCopy';
import { message } from '../../../i18n/messages';
import type { FolderStatus } from '../hooks/useFolderAccess';

const labels = {
  en: {
    selected: 'Selected folder', connect: 'Grant access and use folder',
    pickerFailed: 'The browser could not open this selection. Check site permissions and try again.',
    permissionFailed: 'Read and write access was not granted. Check site permissions, then try again.',
    saveFailed: 'The browser could not save the folder selection. Check site storage settings.',
    current: 'Current location', previous: 'Saved folders', choose: 'Choose a new folder',
    browser: 'This browser', local: 'Local folder', none: 'No folder selected', loading: 'Checking folders…',
    edit: 'Edit label', save: 'Save label', cancel: 'Cancel', placeholder: 'Label only in YADA',
    prompt: 'Grant access', reconnect: 'Reconnect folder', timeout: 'Not responding', failed: 'Could not read folder',
    checking: 'Checking access…', ready: 'Connected', unsupported: 'Local folders are unavailable in this browser.',
    path: 'Your browser shares only the folder name. Add a label to tell folders apart.',
  },
  tr: {
    selected: 'Seçilen klasör', connect: 'İzin ver ve klasörü kullan',
    pickerFailed: 'Tarayıcı klasör seçimini tamamlayamadı. Site izinlerini kontrol edip tekrar dene.',
    permissionFailed: 'Okuma ve yazma izni alınamadı. Site izinlerini kontrol edip tekrar dene.',
    saveFailed: 'Tarayıcı klasör seçimini kaydedemedi. Site depolama ayarlarını kontrol et.',
    current: 'Etkin konum', previous: 'Kayıtlı klasörler', choose: 'Yeni klasör seç',
    browser: 'Bu tarayıcı', local: 'Yerel klasör', none: 'Klasör seçilmedi', loading: 'Klasörler kontrol ediliyor…',
    edit: 'Etiketi düzenle', save: 'Etiketi kaydet', cancel: 'Vazgeç', placeholder: 'Yalnızca YADA’da görünen etiket',
    prompt: 'İzin ver', reconnect: 'Klasörü yeniden bağla', timeout: 'Yanıt vermiyor', failed: 'Klasör okunamadı',
    checking: 'Erişim kontrol ediliyor…', ready: 'Bağlı', unsupported: 'Bu tarayıcı yerel klasörleri desteklemiyor.',
    path: 'Tarayıcı yalnızca klasör adını paylaşır. Klasörleri ayırt etmek için etiket ekleyebilirsin.',
  },
};

export function StorageLocations({ language, status, onChange, busy, setBusy }: {
  language: 'en' | 'tr'; status: FolderStatus; onChange: () => void;
  busy: boolean; setBusy: (value: boolean) => void;
}) {
  const t = labels[language];
  const copy = experienceCopy[language];
  const [folders, setFolders] = useState<SavedDirectory[]>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState<FileSystemDirectoryHandle>();
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState('');
  const local = StorageService.getMode() === 'fs-access';
  const supported = FileSystemAccessDriver.isSupported();
  const driver = StorageService.getLocalFolder();
  const currentId = driver?.directoryId;
  const temporaryName = driver?.sessionOnly ? driver.getRootHandle()?.name : undefined;
  const active = local ? folders?.find(item => item.id === currentId) : undefined;
  const previous = folders?.filter(item => item !== active) ?? [];

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    IDBHandleService.listDirectories().then(items => {
      if (!cancelled) setFolders(items);
    }).catch(() => {
      if (!cancelled) { setError(copy.folderFailed); setFolders([]); }
    });
    return () => { cancelled = true; };
  }, [supported, copy]);

  async function run(action: () => Promise<void>, stage: 'picker' | 'access' | 'storage' = 'storage') {
    setBusy(true);
    setError('');
    try {
      await action();
      setEditing(undefined);
      if (stage !== 'picker') {
        stage = 'storage';
        setFolders(await IDBHandleService.listDirectories());
      }
    } catch (err) {
      const reason = err;
      console.error('[Storage] Folder ' + stage + ' failed', reason);
      const text = stage === 'storage' ? t.saveFailed : reason instanceof FolderError && reason.code === 'timeout'
        ? copy.folderTimeout : stage === 'picker' ? t.pickerFailed : t.permissionFailed;
      setError(text + (reason instanceof DOMException ? ' (' + reason.name + ')' : ''));
    } finally {
      setBusy(false);
    }
  }

  function choose() {
    void run(async () => {
      const handle = await FileSystemAccessDriver.selectDirectory();
      if (handle) setPending(handle);
    }, 'picker');
  }

  function select(handle?: FileSystemDirectoryHandle, knownId?: string) {
    void run(async () => {
      if (handle) await StorageService.connectDirectory(handle, knownId);
      else await StorageService.setStorageMode('localstorage');
      setPending(undefined);
      useAppStore.getState().setRecentWorkspaces([]);
      onChange();
    }, handle ? 'access' : 'storage');
  }

  const title = 'flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider';
  const control = 'flex items-center gap-2 text-left py-2 px-2.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60 disabled:cursor-default';
  const icon = 'shrink-0 text-indigo-600 dark:text-indigo-300';
  const name = (item: SavedDirectory) => {
    const duplicate = folders?.some(other => other.id !== item.id && item.handle.name === other.handle.name);
    return <span className="min-w-0 break-all">{item.label && <span className="block font-semibold">{item.label}</span>}
      <span className="font-mono">{item.handle.name}{duplicate && ' · ' + item.id.slice(0, 6)}</span>
    </span>;
  };
  const editor = (item: SavedDirectory) => editing === item.id ?
    <form className="flex items-center gap-1 w-full" onSubmit={event => {
      event.preventDefault();
      void run(() => IDBHandleService.labelDirectory(item.id, draft));
    }}>
      <input autoFocus className="flex-1 min-w-0 rounded border border-indigo-400 px-2 py-1.5" maxLength={60}
        aria-label={t.placeholder} placeholder={t.placeholder} value={draft} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setEditing(undefined); } }} />
      <button className={control} disabled={busy} type="submit" aria-label={t.save}><Check size={15} /></button>
      <button className={control} type="button" onClick={() => setEditing(undefined)} aria-label={t.cancel}><X size={15} /></button>
    </form> :
    <button type="button" className={control} disabled={busy} title={t.edit} aria-label={t.edit + ' ' + (item.label || item.handle.name)}
      onClick={() => { setDraft(item.label); setEditing(item.id); }}><Pencil size={14} /></button>;

  return <section aria-label={message(language, 'PreferencesModal.storageLocation')} className="space-y-2 text-xs">
    <h4 className={title}><HardDrive size={14} />{t.current}</h4>
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40 px-3 py-2">
      <div className="flex items-center gap-2">
        {local ? <Folder size={17} className={icon} /> : <HardDrive size={17} className={icon} />}
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm">{local ? temporaryName ?? (active ? name(active) : folders && status !== 'checking' ? t.none : t.loading) : t.browser}</div>
          <div className="text-slate-600 dark:text-slate-300" role="status">{local ? t.local + ' · ' + t[status] : 'LocalStorage'}</div>
        </div>
        {active && editing !== active.id && editor(active)}
        {(!local || status === 'ready') && <Check className={icon} size={16} />}
      </div>
      {temporaryName && <p role="status" className="mt-2 leading-relaxed">{copy.folderSession}</p>}
      {active && editing === active.id && editor(active)}
      {active && !pending && status !== 'ready' && status !== 'checking' &&
        <button type="button" disabled={busy} className={control + ' font-semibold ' + icon} onClick={status === 'prompt' ? () => select(active.handle, active.id) : choose}>
          {status === 'prompt' ? t.prompt : t.reconnect}
        </button>}
    </div>
    {pending && <div className="space-y-2 rounded-xl border border-indigo-300 px-3 py-2">
      <h5 className={title}>{t.selected}</h5>
      <p role="status" className="break-all font-mono text-sm font-semibold">{pending.name}</p>
      <p>{copy.folderPermission}</p>
      <div className="flex flex-wrap gap-1">
        <button type="button" disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white disabled:opacity-60 cursor-pointer"
          onClick={() => select(pending)}>{t.connect}</button>
        <button type="button" disabled={busy} className={control} onClick={() => { setPending(undefined); setError(''); }}>{t.cancel}</button>
      </div>
    </div>}
    {error && <p role="alert" className="text-red-600 dark:text-red-300">{error}</p>}
    {!pending && !!previous.length && <div>
      <h5 className={title + ' pt-1'}>{t.previous}</h5>
      <ul className="max-h-36 overflow-auto divide-y divide-slate-200 dark:divide-slate-700">
        {previous.map(item => <li key={item.id} className="flex items-center gap-1">
          {editing !== item.id && <button type="button" disabled={busy} className={control + ' min-w-0 flex-1'} onClick={() => select(item.handle, item.id)}>
            <Folder className={icon} size={15} />{name(item)}
          </button>}
          {editor(item)}
        </li>)}
      </ul>
    </div>}
    <div className="flex flex-wrap gap-1">
      {supported && <button type="button" disabled={busy} className={control + ' font-semibold ' + icon} onClick={choose}>
        <FolderPlus size={16} />{t.choose}
      </button>}
      {local && <button type="button" disabled={busy} className={control} onClick={() => select()}>
        <HardDrive size={16} />{t.browser}
      </button>}
    </div>
    {busy && <p role="status">{t.loading}</p>}
    {supported && !local && folders?.length === 0 && <p>{t.none}</p>}
    <p className="leading-relaxed text-slate-500 dark:text-slate-400">{supported ? copy.folderHint : t.unsupported} {!!folders?.length && t.path}</p>
  </section>;
}
