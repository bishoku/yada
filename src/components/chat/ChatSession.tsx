import { useUiCopy } from '../../i18n/useUiCopy';
import { useEffect, useRef, useState } from 'react';
import { Sparkles, Send, Square, Plus, Play, BookOpen } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { ChatSource } from '../../types';
import { activeProfile, selectProfile } from '../../services/ai/profiles';
import { sourceExists } from '../../services/ai/context';
import { useChatCanvas, observeCanvas, focus } from './canvasBridge';
import { FloatingPanel } from './FloatingPanel';
import { useChat } from './useChat';
import { ChatBubble } from './ChatBubble';
import { SimpleMarkdown } from '../canvas/SimpleMarkdown';

const btn =
  'px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-200 disabled:opacity-40';
const label = (s: ChatSource) => [s.diagramName, s.name].filter(Boolean).join(' › ');
const same = (a: ChatSource, b: ChatSource) => a.diagramId === b.diagramId && a.id === b.id;

export default function Session({
  id,
  path,
  open,
  close,
}: {
  id: string;
  path: string;
  open: boolean;
  close: () => void;
}) {
  const copy = useUiCopy();
  const tr = useAppStore((s) => s.language === 'tr');
  const chat = useChat(path, id, tr);
  const prefs = useAppStore((s) => s.llmPreferences);
  const profile = activeProfile(prefs);
  const doc = useAppStore((s) => s.logicalData);
  const diagrams = useAppStore((s) => s.diagrams);
  useEffect(() => (open ? observeCanvas(path, id) : undefined), [open, path, id]);
  const selected = useChatCanvas((s) => s.selected);
  const [ignored, setIgnored] = useState<string[]>([]);
  useEffect(() => setIgnored([]), [selected]);
  const [refs, setRefs] = useState<ChatSource[]>([]),
    [draft, setDraft] = useState('');
  const end = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: 'nearest' });
  }, [open, chat.messages, chat.partial, chat.guide, chat.error]);
  if (!open) return null;
  const active = diagrams.find((d) => d.id === id)?.name ?? id;
  const selection = selected.filter((key) => !ignored.includes(key));
  const match = draft.match(/(?:^|\s)@([^@\n]*)$/);
  const choices: ChatSource[] = match
    ? [
        ...diagrams.map((d) => ({ diagramId: d.id, diagramName: d.name })),
        ...[...doc.nodes, ...doc.edges].map((n) => ({
          diagramId: id,
          diagramName: active,
          id: n.id,
          name: 'name' in n ? n.name : n.protocol || n.id,
        })),
      ]
        .filter((s) => label(s).toLowerCase().includes(match[1].toLowerCase()))
        .slice(0, 10)
    : [];
  function attach(ref: ChatSource, preserveDraft = false) {
    setRefs((old) => (old.some((r) => same(r, ref)) ? old : [...old, ref]));
    if (match && !preserveDraft) setDraft(draft.slice(0, draft.lastIndexOf('@')));
    input.current?.focus();
  }
  async function navigate(ref: ChatSource) {
    try {
      const current = useAppStore.getState();
      if (ref.diagramId !== id) {
        if (!current.diagrams.some((d) => d.id === ref.diagramId)) throw Error();
        await current.switchDiagram(ref.diagramId);
      }
      const next = useAppStore.getState();
      if (next.activeDiagramId !== ref.diagramId || next.currentWorkspace?.path !== path) return;
      requestAnimationFrame(() => {
        const s = useAppStore.getState();
        if (
          !s.isCollabActive &&
          !s.isReadOnly &&
          s.currentWorkspace?.path === path &&
          s.activeDiagramId === ref.diagramId
        ) {
          try {
            if (!sourceExists({ logical: s.logicalData, visual: s.visualData }, ref)) throw Error();
            if (ref.id && s.viewMode === 'sequence' && !s.schedules[ref.id]) s.setViewMode('freeform');
            focus(s, ref.id);
          } catch {
            void s.openAlert({ title: 'YADA AI', message: tr ? 'Kaynak bulunamadı' : 'Source unavailable' });
          }
        }
      });
    } catch {
      chat.setError(tr ? 'Kaynak açılamadı' : 'Source unavailable');
    }
  }
  function submit() {
    if (!draft.trim() || chat.busy || !chat.ready) return;
    void chat.send(draft.trim(), selection, refs);
    setDraft('');
    setRefs([]);
  }
  const guide = chat.guide;
  const available = profile.toolCalling && doc.sequences.length > 0;
  return (
    <FloatingPanel
      tr={tr}
      close={close}
      clear={() => {
        chat.clear();
        setRefs([]);
        setDraft('');
      }}
    >
      <div className="px-3 py-2 flex gap-2 items-center border-b border-slate-200 dark:border-slate-700">
        {prefs.profiles?.length ? (
          <select
            aria-label={copy.model}
            className="min-w-0 flex-1 truncate bg-transparent"
            value={prefs.activeProfileId ?? prefs.profiles[0].id}
            onChange={(e) => {
              const p = prefs.profiles?.find((p) => p.id === e.target.value);
              if (p) void useAppStore.getState().saveLlmPreferences(selectProfile(prefs, p));
            }}
          >
            {prefs.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.model}
              </option>
            ))}
          </select>
        ) : (
          <span className="truncate">{profile.model}</span>
        )}
        {!profile.toolCalling && (
          <span className="text-[10px] text-slate-500">
            {tr
              ? 'Soru-cevap ve analiz · İşlemler için Tool Calling gerekli'
              : 'Q&A and analysis · Actions require Tool Calling'}
          </span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 p-3 bg-slate-50 dark:bg-slate-950 break-words">
        {!chat.messages.length && (
          <div className="my-6 text-center">
            <Sparkles className="mx-auto text-indigo-500 mb-3" />
            <strong>{active}</strong>
            <p className="mt-2 text-slate-500">
              {tr
                ? 'Bir bileşen seçin veya @ ile kaynak ekleyin.'
                : 'Select a component or add a source with @.'}
            </p>
          </div>
        )}
        {chat.messages.map((m) => (
          <div key={m.id}>
            <ChatBubble message={m} />
            {m.coverage && <p className="text-slate-500 mb-2">{m.coverage}</p>}
            {m.sources?.map((ref, i) =>
              ref.diagramId === id ? (
                <button className={btn + ' mr-1 mb-2'} key={i} onClick={() => void navigate(ref)}>
                  {ref.name || ref.diagramName}
                </button>
              ) : (
                <details key={i} className="mb-2 border-l-2 border-indigo-400 pl-2">
                  <summary className="cursor-pointer font-medium">{label(ref)}</summary>
                  <div className="whitespace-pre-wrap my-2">{ref.details}</div>
                  <button className={btn} onClick={() => void navigate(ref)}>
                    {tr ? 'Diyagramda aç' : 'Open diagram'}
                  </button>{' '}
                  <button className={btn} onClick={() => attach(ref, true)}>
                    {tr ? 'Context’e ekle' : 'Add context'}
                  </button>
                </details>
              ),
            )}
          </div>
        ))}
        {chat.busy && (
          <div role="status" className="py-2">
            <p className="text-indigo-500 animate-pulse">
              {chat.status || (tr ? 'Yanıt hazırlanıyor…' : 'Working…')}
            </p>
            <SimpleMarkdown text={chat.partial} />
          </div>
        )}
        {chat.pending && (
          <div className="flex gap-2">
            <button className={btn} onClick={() => chat.decide(true)}>
              {tr ? 'Onayla ve uygula' : 'Approve and apply'}
            </button>
            <button className={btn} onClick={() => chat.decide(false)}>
              {tr ? 'İptal' : 'Cancel'}
            </button>
            <button className={btn} onClick={() => input.current?.focus()}>
              {tr ? 'Revizyon iste' : 'Request revision'}
            </button>
          </div>
        )}
        {chat.error && (
          <div role="alert" className="text-rose-600 my-2">
            {chat.error}{' '}
            {chat.retry && (
              <button className={btn} onClick={chat.retry}>
                {tr ? 'Tekrar dene' : 'Retry'}
              </button>
            )}
          </div>
        )}
        {guide && (
          <div className="rounded-xl p-3 bg-indigo-50 dark:bg-indigo-950 my-2">
            <strong>
              {guide.index + 1} / {guide.groups.length}
            </strong>
            {guide.groups[guide.index].steps.map((step) => (
              <p key={step.id} className="my-2">
                {step.text}
              </p>
            ))}
            <button
              className={btn}
              disabled={!guide.index}
              onClick={() => chat.go(guide.groups, guide.index - 1)}
            >
              {tr ? 'Önceki' : 'Previous'}
            </button>
            <button
              className={btn}
              disabled={guide.index + 1 === guide.groups.length}
              onClick={() => chat.go(guide.groups, guide.index + 1)}
            >
              {tr ? 'Sonraki' : 'Next'}
            </button>
            <button className={btn} onClick={chat.resetPlayback}>
              {tr ? 'Anlatımı bitir' : 'Finish'}
            </button>
          </div>
        )}
        <div ref={end} />
      </div>
      <div className="p-3 border-t border-slate-200 dark:border-slate-700">
        {available && !guide && (
          <div className="flex gap-2 mb-2">
            <button
              className={btn}
              onClick={() => {
                chat.resetPlayback();
                useAppStore.getState().startPlayback();
              }}
            >
              <Play size={12} className="inline" /> {tr ? 'Oynat' : 'Play'}
            </button>
            <button
              className={btn}
              onClick={() =>
                void chat.send(
                  tr ? 'Akışı adım adım anlat.' : 'Explain this flow step by step.',
                  selection,
                  refs,
                )
              }
              disabled={chat.busy || !chat.ready}
            >
              <BookOpen size={12} className="inline" /> {tr ? 'Adım adım anlat' : 'Explain step by step'}
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-1 max-h-20 overflow-auto">
          {selection.map((key) => (
            <button key={key} className={btn} onClick={() => setIgnored((old) => [...old, key])}>
              {doc.nodes.find((n) => n.id === key)?.name ?? key} ×
            </button>
          ))}
          {refs.map((ref, i) => (
            <button key={i} className={btn} onClick={() => setRefs(refs.filter((r) => !same(r, ref)))}>
              {label(ref)} ×
            </button>
          ))}
        </div>
        {match && (
          <div className="max-h-28 overflow-auto">
            {choices.map((ref, i) => (
              <button
                key={i}
                className="block text-left p-1 hover:text-indigo-500"
                onClick={() => attach(ref)}
              >
                {label(ref)}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-end gap-2">
          <button
            className={btn}
            title={tr ? 'Kaynak seç' : 'Choose source'}
            onClick={() => {
              setDraft(draft + ' @');
              input.current?.focus();
            }}
          >
            <Plus size={16} />
          </button>
          <textarea
            ref={input}
            rows={2}
            className="flex-1 min-w-0 resize-none bg-transparent rounded-lg p-2 border border-slate-300 dark:border-slate-700"
            value={draft}
            placeholder={tr ? 'Diyagram hakkında yazın…' : 'Ask about this diagram…'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (match && choices.length) attach(choices[0]);
                else submit();
              }
            }}
          />
          <button
            className="rounded-xl bg-indigo-600 text-white p-2 disabled:opacity-40"
            title={chat.busy ? (tr ? 'Durdur' : 'Stop') : tr ? 'Gönder' : 'Send'}
            onClick={chat.busy ? chat.stop : submit}
            disabled={!chat.busy && (!draft.trim() || !chat.ready)}
          >
            {chat.busy ? <Square size={16} /> : <Send size={16} />}
          </button>
        </div>
      </div>
    </FloatingPanel>
  );
}
